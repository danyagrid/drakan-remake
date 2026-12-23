# Drakan/Drakan_AiO_Patch_Final2.170/Drakan Demo/Drakan.exe

| Field | Value |
|---|---|
| category | demo, community-patched (mini AiO) |
| format | PE |
| size | 516096 |
| sha256 | 344d6f58df3a7e838343c2fc591a972975a2c55f440d53cefa8d74f4d8836e74 |
| machine | x86 (i386) |
| dll | False |
| timestamp | 1999-05-23 23:41:19 UTC |
| linker | 6.00 |
| subsystem | Windows GUI |
| image_base | 0x400000 |
| entry_rva | 0x61935 |
| entry_section | .text |
| packing | none |
| debug | None |

## Version information

- FileVersion(fixed): 1.0.0.1
- ProductVersion(fixed): 1.0.0.1
- CompanyName: Surreal Software, Inc.
- FileDescription: Engine
- FileVersion: 1, 0, 0, 1
- InternalName: Engine
- LegalCopyright: Copyright © 1998
- OriginalFilename: Engine.exe
- ProductName: Surreal Software Riot Engine
- ProductVersion: 1, 0, 0, 1

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x6bd0e | 0x6c000 | 6.534 | 0x60000020 |
| .rdata | 0x6d000 | 0x5114 | 0x6000 | 5.302 | 0x40000040 |
| .data | 0x73000 | 0xc758 | 0x4000 | 5.093 | 0xc0000040 |
| .rsrc | 0x80000 | 0x62f0 | 0x7000 | 3.227 | 0x40000040 |

## Rich header (product id, build, count)

- 12 / 7291 x1
- 14 / 7299 x33
- 1 / 0 x179
- 19 / 8034 x25
- 0 / 0 x21
- 10 / 8168 x119
- 11 / 8168 x119
- 6 / 1720 x1

## Imports

- **DSOUND.dll** (2): #1, #2
- **DINPUT.dll** (1): DirectInputCreateA
- **DDRAW.dll** (2): DirectDrawCreate, DirectDrawEnumerateA
- **COMCTL32.dll** (3): ImageList_LoadImageA, #17, ImageList_Destroy
- **KERNEL32.dll** (80): FindFirstFileA, LockResource, LoadResource, FreeLibrary, GetProcAddress, LoadLibraryA, QueryPerformanceFrequency, OutputDebugStringA, FindResourceA, SetCurrentDirectoryA, CloseHandle, SetFilePointer, ReadFile, CreateFileA, WriteFile, GetLastError, FindNextFileA, GetFullPathNameA, SizeofResource, GlobalReAlloc, GetCommandLineA, GetTimeZoneInformation, IsBadCodePtr, IsBadReadPtr, SetUnhandledExceptionFilter, FlushFileBuffers, IsBadWritePtr, VirtualAlloc, VirtualFree, HeapCreate, HeapDestroy, GetEnvironmentStringsW, GetEnvironmentStrings, FreeEnvironmentStringsW, FreeEnvironmentStringsA, GetModuleFileNameA, UnhandledExceptionFilter, RaiseException, LCMapStringW, LCMapStringA, MultiByteToWideChar, SetEndOfFile, SetStdHandle, HeapSize, HeapReAlloc, GetStdHandle, SetHandleCount, HeapFree, HeapAlloc, GetVersion, GlobalHandle, GetStartupInfoA, GetModuleHandleA, WideCharToMultiByte, GetFileType, PeekNamedPipe, GetFileInformationByHandle, FileTimeToLocalFileTime, FileTimeToSystemTime, CreateDirectoryA, GetCurrentProcess, TerminateProcess, ExitProcess, RtlUnwind, GetStringTypeW, GetStringTypeA, GetCPInfo, GetACP, GetOEMCP, GlobalAlloc, GlobalLock, GetCurrentDirectoryA, FindClose, GlobalUnlock, SetEnvironmentVariableA, CompareStringW, CompareStringA, QueryPerformanceCounter, GetTickCount, GlobalFree
- **USER32.dll** (52): PeekMessageA, RedrawWindow, RegisterClassExA, PostMessageA, InflateRect, SystemParametersInfoA, SetCursor, GetDC, ReleaseDC, SetFocus, GetWindowLongA, TranslateMessage, DispatchMessageA, CreateDialogIndirectParamA, MessageBoxA, UpdateWindow, wsprintfA, SetClassLongA, CreateWindowExA, ShowWindow, LoadCursorA, LoadIconA, RegisterClassA, ClipCursor, GetActiveWindow, LoadStringA, DestroyWindow, PostQuitMessage, DefWindowProcA, BeginPaint, IsIconic, EndPaint, GetDesktopWindow, GetWindowRect, SetWindowPos, CheckDlgButton, GetClientRect, AdjustWindowRectEx, GetSystemMetrics, IsRectEmpty, SetRect, UnregisterClassA, DefDlgProcA, EnableWindow, GetAsyncKeyState, MapWindowPoints, SetWindowTextA, SetWindowLongA, SetDlgItemTextA, SendMessageA, IsDlgButtonChecked, GetDlgItem
- **GDI32.dll** (4): CreatePalette, DeleteObject, GetStockObject, GetDeviceCaps
- **comdlg32.dll** (2): GetSaveFileNameA, GetOpenFileNameA
- **ADVAPI32.dll** (7): RegSetValueExA, RegCloseKey, RegQueryValueExA, RegOpenKeyA, RegFlushKey, RegCreateKeyExA, RegOpenKeyExA
- **ole32.dll** (3): CoUninitialize, CoInitialize, CoCreateInstance
- **MPR.dll** (1): WNetGetConnectionA
- **WS2_32.dll** (23): #116, #115, #10, #21, #2, #20, #4, #8, #17, #23, #11, #19, #16, #3, #52, #9, #15, #101, #1, #12, #6, #111, #112

## Resources

CURSOR x3, BITMAP x3, ICON x6, MENU x1, DIALOG x4, STRING x2, GROUP_CURSOR x2, GROUP_ICON x3, VERSION x1

## MSVC RTTI type names (6)

```
.?AVfilebuf@@
.?AVifstream@@
.?AVios@@
.?AVistream@@
.?AVstreambuf@@
.?AVtype_info@@
```
