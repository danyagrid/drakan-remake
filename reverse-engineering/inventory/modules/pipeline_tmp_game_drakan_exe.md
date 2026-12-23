# pipeline/tmp/game/drakan.exe

| Field | Value |
|---|---|
| category | retail original (disc image, extracted by the pipeline) |
| format | PE |
| size | 552960 |
| sha256 | 23630f48e20e8a9f42026501165ae1df407cfcee545a784ec930a4c25ee70648 |
| machine | x86 (i386) |
| dll | False |
| timestamp | 1999-08-02 20:05:59 UTC |
| linker | 6.00 |
| subsystem | Windows GUI |
| image_base | 0x400000 |
| entry_rva | 0x68e20 |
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
| .text | 0x1000 | 0x73e2e | 0x74000 | 6.529 | 0x60000020 |
| .rdata | 0x75000 | 0x5a66 | 0x6000 | 5.696 | 0x40000040 |
| .data | 0x7b000 | 0xce58 | 0x5000 | 4.605 | 0xc0000040 |
| .rsrc | 0x88000 | 0x6dc0 | 0x7000 | 3.408 | 0x40000040 |

## Rich header (product id, build, count)

- 12 / 7291 x1
- 14 / 7299 x36
- 11 / 8168 x24
- 1 / 0 x215
- 19 / 8034 x27
- 0 / 0 x21
- 10 / 8168 x140
- 11 / 8447 x112
- 6 / 1735 x1

## Imports

- **DSOUND.dll** (2): #1, #2
- **DINPUT.dll** (1): DirectInputCreateA
- **DDRAW.dll** (2): DirectDrawCreate, DirectDrawEnumerateA
- **COMCTL32.dll** (3): ImageList_LoadImageA, #17, ImageList_Destroy
- **KERNEL32.dll** (104): FindFirstFileA, CreateFileA, GetLastError, SetFileAttributesA, GetVolumeInformationA, GetDiskFreeSpaceA, GetDriveTypeA, FindResourceA, OutputDebugStringA, LockResource, LoadResource, FreeLibrary, GetProcAddress, LoadLibraryA, QueryPerformanceFrequency, SetCurrentDirectoryA, CloseHandle, GetFullPathNameA, LeaveCriticalSection, ResumeThread, SetThreadPriority, InitializeCriticalSection, DeleteCriticalSection, WaitForSingleObject, SetFilePointer, ReadFile, WriteFile, TerminateThread, SetEvent, CreateEventA, EnterCriticalSection, GetFileSize, FindNextFileA, SizeofResource, GetCommandLineA, GlobalUnlock, GetTimeZoneInformation, MultiByteToWideChar, SetEndOfFile, SetStdHandle, HeapSize, HeapReAlloc, TlsGetValue, SetLastError, TlsAlloc, GetStdHandle, SetHandleCount, GetCurrentProcess, TerminateProcess, ExitThread, TlsSetValue, GetCurrentThreadId, CreateThread, ExitProcess, GetVersion, GetStartupInfoA, GetModuleHandleA, HeapAlloc, HeapFree, WideCharToMultiByte, InterlockedIncrement, InterlockedDecrement, GetFileType, PeekNamedPipe, GetFileInformationByHandle, FileTimeToLocalFileTime, FileTimeToSystemTime, CreateDirectoryA, RtlUnwind, LCMapStringA, LCMapStringW, RaiseException, HeapDestroy, HeapCreate, VirtualFree, VirtualAlloc, IsBadWritePtr, UnhandledExceptionFilter, GetModuleFileNameA, FreeEnvironmentStringsA, FreeEnvironmentStringsW, GetEnvironmentStrings, GetEnvironmentStringsW, GetCPInfo, GetACP, GetCurrentDirectoryA, GetOEMCP, SetEnvironmentVariableA, CompareStringW, CompareStringA, QueryPerformanceCounter, GetTickCount, GlobalFree, GlobalHandle, FindClose, GlobalReAlloc, GlobalLock, GlobalAlloc, FlushFileBuffers, GetStringTypeW, GetStringTypeA, SetUnhandledExceptionFilter, IsBadCodePtr, IsBadReadPtr
- **USER32.dll** (55): GetSystemMetrics, SystemParametersInfoA, LoadStringA, ShowCursor, PeekMessageA, UpdateWindow, FindWindowA, RegisterClassExA, InflateRect, GetDC, ReleaseDC, GetClientRect, AdjustWindowRectEx, SetCursor, IsRectEmpty, SetRect, UnregisterClassA, DefDlgProcA, GetWindowLongA, SetFocus, CreateDialogIndirectParamA, MapWindowPoints, SetWindowLongA, SetDlgItemTextA, SendMessageA, IsDlgButtonChecked, GetDlgItem, EnableWindow, CheckDlgButton, GetAsyncKeyState, GetDesktopWindow, MessageBoxA, GetWindowRect, SetWindowPos, SetWindowTextA, IsIconic, BeginPaint, EndPaint, PostQuitMessage, DestroyWindow, GetKeyState, DefWindowProcA, GetActiveWindow, ClipCursor, LoadIconA, LoadCursorA, RegisterClassA, CreateWindowExA, SetClassLongA, wsprintfA, TranslateMessage, DispatchMessageA, PostMessageA, RedrawWindow, ShowWindow
- **GDI32.dll** (4): CreatePalette, DeleteObject, GetStockObject, GetDeviceCaps
- **comdlg32.dll** (2): GetSaveFileNameA, GetOpenFileNameA
- **ADVAPI32.dll** (7): RegSetValueExA, RegCloseKey, RegQueryValueExA, RegOpenKeyA, RegFlushKey, RegCreateKeyExA, RegOpenKeyExA
- **ole32.dll** (3): CoUninitialize, CoInitialize, CoCreateInstance
- **MPR.dll** (1): WNetGetConnectionA
- **WS2_32.dll** (22): #101, #10, #115, #116, #4, #20, #17, #23, #8, #19, #16, #11, #52, #3, #2, #112, #21, #15, #12, #111, #1, #9
- **WINMM.dll** (1): mciSendCommandA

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
