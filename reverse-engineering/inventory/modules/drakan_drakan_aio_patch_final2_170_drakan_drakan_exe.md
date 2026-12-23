# Drakan/Drakan_AiO_Patch_Final2.170/Drakan/Drakan.exe

| Field | Value |
|---|---|
| category | community-patched game binary (AiO 2.170, based on 1.445) |
| format | PE |
| size | 561152 |
| sha256 | 0d0cbabc9a2603a9e467c8ee595806edd09c476ba37d9272f9badf0558bb598b |
| machine | x86 (i386) |
| dll | False |
| timestamp | 2000-02-02 02:57:49 UTC |
| linker | 6.00 |
| subsystem | Windows GUI |
| image_base | 0x400000 |
| entry_rva | 0x6c460 |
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
| .text | 0x1000 | 0x7756d | 0x78000 | 6.539 | 0x60000020 |
| .rdata | 0x79000 | 0x5f24 | 0x6000 | 5.899 | 0x40000040 |
| .data | 0x7f000 | 0xcf58 | 0x5000 | 4.678 | 0xc0000040 |
| .data2 | 0x8c000 | 0x1000 | 0x1000 | 0.290 | 0xc0000040 |
| .rsrc | 0x8d000 | 0x32b7 | 0x4000 | 3.507 | 0x40000040 |

## Rich header (product id, build, count)

- 12 / 7291 x1
- 14 / 7299 x36
- 11 / 8168 x24
- 1 / 0 x219
- 19 / 8034 x27
- 0 / 0 x21
- 10 / 8168 x142
- 11 / 8447 x118
- 6 / 1735 x1

## Imports

- **DSOUND.dll** (2): #1, #2
- **DINPUT.dll** (1): DirectInputCreateA
- **DDRAW.dll** (2): DirectDrawCreate, DirectDrawEnumerateA
- **COMCTL32.dll** (3): ImageList_LoadImageA, #17, ImageList_Destroy
- **KERNEL32.dll** (107): CloseHandle, CreateFileA, SetCurrentDirectoryA, GetLastError, SetFileAttributesA, GetVolumeInformationA, GetDiskFreeSpaceA, GetDriveTypeA, OutputDebugStringA, LockResource, LoadResource, FindResourceA, FreeLibrary, GetProcAddress, LoadLibraryA, QueryPerformanceFrequency, FindClose, FindFirstFileA, GetFullPathNameA, WaitForSingleObject, LeaveCriticalSection, ResumeThread, SetThreadPriority, InitializeCriticalSection, DeleteCriticalSection, WaitForMultipleObjects, SetEvent, SetFilePointer, ReadFile, WriteFile, TerminateThread, CreateEventA, EnterCriticalSection, GetFileSize, FindNextFileA, GetCommandLineA, SizeofResource, GlobalReAlloc, GetTimeZoneInformation, GetStringTypeW, SetStdHandle, HeapSize, TlsGetValue, SetLastError, TlsAlloc, GetStdHandle, SetHandleCount, GetCurrentProcess, TerminateProcess, ExitThread, TlsSetValue, GetCurrentThreadId, CreateThread, ExitProcess, GetVersion, GetStartupInfoA, GetModuleHandleA, HeapReAlloc, HeapFree, HeapAlloc, WideCharToMultiByte, InterlockedIncrement, InterlockedDecrement, GetFileType, PeekNamedPipe, GetFileInformationByHandle, FileTimeToLocalFileTime, FileTimeToSystemTime, DeleteFileA, CreateDirectoryA, RtlUnwind, SetEndOfFile, MultiByteToWideChar, LCMapStringA, LCMapStringW, RaiseException, HeapDestroy, HeapCreate, VirtualFree, VirtualAlloc, IsBadWritePtr, UnhandledExceptionFilter, GetModuleFileNameA, FreeEnvironmentStringsA, FreeEnvironmentStringsW, GetEnvironmentStrings, GetCPInfo, GetEnvironmentStringsW, Sleep, GetStringTypeA, SetEnvironmentVariableA, CompareStringW, CompareStringA, QueryPerformanceCounter, GetTickCount, GlobalFree, GlobalHandle, GlobalUnlock, GetCurrentDirectoryA, GlobalLock, GlobalAlloc, IsBadCodePtr, FlushFileBuffers, IsBadReadPtr, GetOEMCP, GetACP, SetUnhandledExceptionFilter
- **USER32.dll** (56): ShowCursor, ShowWindow, RedrawWindow, GetSystemMetrics, SystemParametersInfoA, PeekMessageA, GetMessageA, FindWindowA, RegisterClassExA, InflateRect, GetDC, ReleaseDC, GetClientRect, AdjustWindowRectEx, SetCursor, IsRectEmpty, SetRect, UnregisterClassA, DefDlgProcA, GetWindowLongA, SetFocus, CreateDialogIndirectParamA, MapWindowPoints, SetWindowLongA, SetDlgItemTextA, wsprintfA, SendMessageA, IsDlgButtonChecked, GetDlgItem, EnableWindow, CheckDlgButton, GetAsyncKeyState, GetDesktopWindow, GetWindowRect, SetWindowPos, SetWindowTextA, IsIconic, BeginPaint, EndPaint, PostQuitMessage, DestroyWindow, GetKeyState, DefWindowProcA, GetActiveWindow, ClipCursor, LoadIconA, LoadCursorA, RegisterClassA, CreateWindowExA, SetClassLongA, MessageBoxA, DispatchMessageA, TranslateMessage, CharUpperA, PostMessageA, LoadStringA
- **GDI32.dll** (4): GetDeviceCaps, GetStockObject, CreatePalette, DeleteObject
- **comdlg32.dll** (2): GetSaveFileNameA, GetOpenFileNameA
- **ADVAPI32.dll** (7): RegSetValueExA, RegCloseKey, RegQueryValueExA, RegOpenKeyA, RegFlushKey, RegCreateKeyExA, RegOpenKeyExA
- **ole32.dll** (3): CoUninitialize, CoInitialize, CoCreateInstance
- **MPR.dll** (1): WNetGetConnectionA
- **WS2_32.dll** (27): #101, #4, #20, #17, #8, #52, #19, #16, #9, #3, #2, #1, #6, WSAEnumNetworkEvents, #112, #23, #116, #15, #12, #21, #13, #11, #10, #111, #115, WSAEventSelect, #5
- **WINMM.dll** (1): mciSendCommandA

## Resources

CURSOR x3, BITMAP x1, ICON x6, MENU x1, STRING x1, GROUP_CURSOR x2, GROUP_ICON x3, VERSION x1, MANIFEST x1

## MSVC RTTI type names (6)

```
.?AVfilebuf@@
.?AVifstream@@
.?AVios@@
.?AVistream@@
.?AVstreambuf@@
.?AVtype_info@@
```
