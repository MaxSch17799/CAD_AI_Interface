param([long]$WindowHandle, [switch]$ValidateOnly)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class CadVoiceTyping {
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int dx,dy; public uint mouseData,dwFlags,time; public UIntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT { public ushort vk,scan; public uint flags,time; public UIntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct UNION { [FieldOffset(0)] public MOUSEINPUT mouse; [FieldOffset(0)] public KEYBDINPUT key; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public uint type; public UNION data; }
  [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(uint count, INPUT[] input, int size);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
  static INPUT Key(ushort key, bool up) { return new INPUT { type=1, data=new UNION { key=new KEYBDINPUT { vk=key, flags=up ? 2u : 0u } } }; }
  public static void Validate() {
    if(Marshal.SizeOf(typeof(INPUT)) != (IntPtr.Size==8 ? 40 : 28)) throw new Exception("Unexpected Windows INPUT layout.");
  }
  public static void Open(long window) {
    Validate();
    if(window==0 || GetForegroundWindow()!=new IntPtr(window)) throw new Exception("CAD Copilot is no longer the foreground window.");
    foreach(int key in new int[]{0x10,0x11,0x12,0x5B,0x5C}) if((GetAsyncKeyState(key)&0x8000)!=0) throw new Exception("Release modifier keys before opening voice typing.");
    // This helper supports exactly Win+H. No configurable keyboard input or audio capture.
    INPUT[] keys = {Key(0x5B,false),Key(0x48,false),Key(0x48,true),Key(0x5B,true)};
    if(SendInput(4,keys,Marshal.SizeOf(typeof(INPUT)))!=4) {
      SendInput(2,new INPUT[]{Key(0x48,true),Key(0x5B,true)},Marshal.SizeOf(typeof(INPUT)));
      throw new Exception("Windows did not accept the voice typing shortcut.");
    }
  }
}
'@
if ($ValidateOnly) { [CadVoiceTyping]::Validate(); Write-Output 'INPUT layout validated; no keys sent or microphone opened.' }
else { [CadVoiceTyping]::Open($WindowHandle) }
