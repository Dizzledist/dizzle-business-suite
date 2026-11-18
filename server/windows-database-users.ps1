param([Parameter(Mandatory=$true)][string]$DatabasePath)
$ErrorActionPreference='Stop'
try {
 if($PSVersionTable.PSVersion.Major -lt 7){throw 'PowerShell 7 is required for in-memory inspection compilation.'}
 Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
public static class DizzleDatabaseUsers {
 [StructLayout(LayoutKind.Sequential)] public struct UniqueProcess { public uint Pid; public System.Runtime.InteropServices.ComTypes.FILETIME Started; }
 [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] public struct Info {
  public UniqueProcess Process;
  [MarshalAs(UnmanagedType.ByValTStr,SizeConst=256)] public string AppName;
  [MarshalAs(UnmanagedType.ByValTStr,SizeConst=64)] public string ServiceName;
  public int AppType; public uint Status; public uint SessionId;
  [MarshalAs(UnmanagedType.Bool)] public bool Restartable;
 }
 [DllImport("rstrtmgr.dll",CharSet=CharSet.Unicode)] static extern int RmStartSession(out uint handle,uint flags,StringBuilder key);
 [DllImport("rstrtmgr.dll",CharSet=CharSet.Unicode)] static extern int RmRegisterResources(uint handle,uint files,string[] paths,uint apps,IntPtr appList,uint services,string[] serviceList);
 [DllImport("rstrtmgr.dll")] static extern int RmGetList(uint handle,out uint needed,ref uint count,[In,Out] Info[] info,out uint reasons);
 [DllImport("rstrtmgr.dll")] static extern int RmEndSession(uint handle);
 public static uint[] Query(string path){
  uint handle;int code=RmStartSession(out handle,0,new StringBuilder(33));
  if(code!=0)throw new Exception("Resource inspection unavailable.");
  try{
   if(RmRegisterResources(handle,1,new[]{path},0,IntPtr.Zero,0,null)!=0)throw new Exception("Registration unavailable.");
   uint needed=0,count=0,reasons=0;Info[] info=null;
   for(int attempt=0;attempt<3;attempt++){
    code=RmGetList(handle,out needed,ref count,info,out reasons);
    if(code==0){var ids=new List<uint>();for(int i=0;i<count;i++)ids.Add(info[i].Process.Pid);return ids.ToArray();}
    if(code!=234)throw new Exception("Inspection unavailable.");
    info=new Info[needed];count=needed;
   }
   throw new Exception("Resource list changed repeatedly.");
  }finally{RmEndSession(handle);}
 }
}
'@
 $ids=@([DizzleDatabaseUsers]::Query($DatabasePath))
 [pscustomobject]@{status=if($ids.Count){'in-use'}else{'unused'};processIds=$ids} | ConvertTo-Json -Compress
}catch{
 [pscustomobject]@{status='unknown';processIds=@()} | ConvertTo-Json -Compress
}
