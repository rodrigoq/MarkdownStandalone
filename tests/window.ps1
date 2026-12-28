# Lee y maneja las ventanas del ejecutable desde las pruebas.
param([int]$Id,[string]$Action,[int]$Button)
Add-Type @"
using System;using System.Text;using System.Runtime.InteropServices;
public class W{ public delegate bool P(IntPtr h,IntPtr l);
[DllImport("user32.dll")]public static extern bool EnumWindows(P p,IntPtr l);
[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern int GetClassName(IntPtr h,StringBuilder s,int n);
[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
[DllImport("user32.dll")]public static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")]public static extern bool PostMessage(IntPtr h,uint m,IntPtr w,IntPtr l);
[DllImport("shell32.dll",CharSet=CharSet.Unicode)]public static extern uint ExtractIconEx(string f,int i,IntPtr a,IntPtr b,uint n);
public static IntPtr Find(uint pid,bool dlg){IntPtr r=IntPtr.Zero;EnumWindows((h,l)=>{uint p;GetWindowThreadProcessId(h,out p);if(p==pid&&IsWindowVisible(h)){var c=new StringBuilder(99);GetClassName(h,c,99);if(dlg?c.ToString()=="#32770":c.ToString().StartsWith("WindowsForms")){r=h;return false;}}return true;},IntPtr.Zero);return r;}
public static string T(IntPtr h){var s=new StringBuilder(500);GetWindowText(h,s,500);return s.ToString();}}
"@
[Console]::OutputEncoding=[Text.Encoding]::UTF8
switch($Action){
 'icons'{[W]::ExtractIconEx((Get-Process -Id $Id).Path,-1,0,0,0)}
 'title'{[W]::T([W]::Find($Id,$false))}
 'close'{[void][W]::PostMessage([W]::Find($Id,$false),0x10,0,0)}
 'activate'{[void][W]::PostMessage([W]::Find($Id,$false),0x6,0,0);Start-Sleep -m 200;[void][W]::PostMessage([W]::Find($Id,$false),0x6,1,0)}
 'escape'{for($i=0;$i -lt 30;$i++){$d=[W]::Find($Id,$true);if($d -ne 0){[void][W]::PostMessage($d,0x100,0x1B,0);Start-Sleep -m 500;if([W]::Find($Id,$true) -eq 0){'closed'}else{'open'};return};Start-Sleep -m 200};'no dialog'}
 'press'{for($i=0;$i -lt 30;$i++){$d=[W]::Find($Id,$true);if($d -ne 0){[void][W]::PostMessage($d,0x111,$Button,0);'pressed';return};Start-Sleep -m 200};'no dialog'}
}
