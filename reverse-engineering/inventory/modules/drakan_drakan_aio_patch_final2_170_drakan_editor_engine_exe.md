# Drakan/Drakan_AiO_Patch_Final2.170/Drakan/Editor/Engine.exe

| Field | Value |
|---|---|
| category | official editing tools, community-patched (AiO 2.170) |
| format | PE |
| size | 606208 |
| sha256 | 11a1cf38eefd8886a9a12ed3a3ca56008e7fa1201b98131dca2c4290f04cff27 |
| machine | x86 (i386) |
| dll | False |
| timestamp | 1999-10-08 02:03:51 UTC |
| linker | 6.00 |
| subsystem | Windows GUI |
| image_base | 0x400000 |
| entry_rva | 0x76a60 |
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
| .text | 0x1000 | 0x81995 | 0x82000 | 6.556 | 0x60000020 |
| .rdata | 0x83000 | 0x6248 | 0x7000 | 5.382 | 0x40000040 |
| .data | 0x8a000 | 0xd518 | 0x5000 | 4.878 | 0xc0000040 |
| .rsrc | 0x98000 | 0x32b7 | 0x4000 | 3.535 | 0x40000040 |
| .NewIT | 0x9c000 | 0x170 | 0x1000 | 0.475 | 0xc0000040 |

## Rich header (product id, build, count)

- 12 / 7291 x1
- 14 / 7299 x36
- 11 / 8168 x28
- 1 / 0 x239
- 19 / 8034 x27
- 0 / 0 x21
- 10 / 8168 x144
- 11 / 8447 x122
- 6 / 1735 x1

## Imports

- **DSOUND.dll** (2): #1, #2
- **DINPUT.dll** (1): DirectInputCreateA
- **DDRAW.dll** (2): DirectDrawCreate, DirectDrawEnumerateA
- **COMCTL32.dll** (3): ImageList_LoadImageA, #17, ImageList_Destroy
- **KERNEL32.dll** (114): SetCurrentDirectoryA, CloseHandle, CreateFileA, GetLastError, SetFileAttributesA, FindFirstFileA, GetVolumeInformationA, GetDiskFreeSpaceA, GetDriveTypeA, OutputDebugStringA, LockResource, LoadResource, FindResourceA, FreeLibrary, FindClose, QueryPerformanceCounter, QueryPerformanceFrequency, GetCommandLineA, SetThreadPriority, GetThreadPriority, GetCurrentThread, SizeofResource, GetFullPathNameA, GetCurrentDirectoryA, FindNextFileA, ResumeThread, InitializeCriticalSection, DeleteCriticalSection, WaitForMultipleObjects, SetEvent, UnmapViewOfFile, MapViewOfFile, OpenFileMappingA, CreateFileMappingA, SetFilePointer, ReadFile, WriteFile, TerminateThread, CreateEventA, EnterCriticalSection, GetFileSize, GetTickCount, GetTempPathA, GlobalFree, GlobalHandle, GlobalUnlock, GlobalReAlloc, GlobalLock, GlobalAlloc, WaitForSingleObject, Sleep, LeaveCriticalSection, GetProcAddress, LoadLibraryA, FlushFileBuffers, SetLastError, TlsGetValue, GetStdHandle, SetHandleCount, TlsAlloc, TerminateProcess, ExitThread, GetCurrentProcess, GetCurrentThreadId, CreateThread, TlsSetValue, GetVersion, GetStartupInfoA, ExitProcess, HeapFree, HeapReAlloc, GetModuleHandleA, WideCharToMultiByte, InterlockedIncrement, HeapAlloc, GetFileType, PeekNamedPipe, InterlockedDecrement, FileTimeToLocalFileTime, FileTimeToSystemTime, GetFileInformationByHandle, DeleteFileA, RtlUnwind, HeapSize, CreateDirectoryA, SetStdHandle, SetEndOfFile, MultiByteToWideChar, LCMapStringA, LCMapStringW, RaiseException, HeapDestroy, HeapCreate, VirtualFree, VirtualAlloc, IsBadWritePtr, UnhandledExceptionFilter, GetModuleFileNameA, FreeEnvironmentStringsA, FreeEnvironmentStringsW, GetEnvironmentStrings, GetEnvironmentStringsW, GetCPInfo, GetACP, GetOEMCP, SetUnhandledExceptionFilter, IsBadReadPtr, IsBadCodePtr, GetStringTypeA, GetStringTypeW, SetEnvironmentVariableA, CompareStringW, CompareStringA, GetTimeZoneInformation
- **USER32.dll** (70): ShowCursor, RedrawWindow, CreateDialogIndirectParamA, ShowWindow, CharUpperA, PostMessageA, GetSystemMetrics, TranslateMessage, DispatchMessageA, MessageBoxA, SetClassLongA, FindWindowA, RegisterClassExA, GetCapture, ReleaseCapture, SetCapture, SetCursorPos, CreateWindowExA, GetMenu, LoadMenuA, SetMenu, SetForegroundWindow, CheckMenuRadioItem, ModifyMenuA, EnableMenuItem, CheckMenuItem, MessageBeep, InflateRect, GetDC, ReleaseDC, GetClientRect, AdjustWindowRectEx, SetCursor, IsRectEmpty, SetRect, DefDlgProcA, SystemParametersInfoA, SetWindowLongA, MapWindowPoints, UnregisterClassA, IsDlgButtonChecked, SetDlgItemTextA, SendMessageA, CheckDlgButton, GetDlgItem, EnableWindow, wsprintfA, GetAsyncKeyState, GetDesktopWindow, SetWindowTextA, GetWindowRect, SetWindowPos, EndPaint, IsIconic, BeginPaint, GetKeyState, PostQuitMessage, DestroyWindow, ClipCursor, DefWindowProcA, GetActiveWindow, LoadCursorA, LoadStringA, LoadIconA, UpdateWindow, RegisterClassA, PeekMessageA, SetFocus, GetWindowLongA, DestroyMenu
- **GDI32.dll** (4): DeleteObject, GetDeviceCaps, CreatePalette, GetStockObject
- **comdlg32.dll** (2): GetSaveFileNameA, GetOpenFileNameA
- **ADVAPI32.dll** (7): RegCreateKeyExA, RegOpenKeyExA, RegOpenKeyA, RegFlushKey, RegCloseKey, RegQueryValueExA, RegSetValueExA
- **ole32.dll** (3): CoUninitialize, CoInitialize, CoCreateInstance
- **MPR.dll** (1): WNetGetConnectionA
- **WS2_32.dll** (27): #101, #4, #20, #17, #8, #52, #19, #16, #9, #3, #2, #1, #6, #5, WSAEnumNetworkEvents, #112, #23, WSAEventSelect, #115, #116, #15, #12, #21, #13, #11, #10, #111
- **WINMM.dll** (1): mciSendCommandA
- **USER32.dll** (2): GetMessageA, SendNotifyMessageA

## Resources

CURSOR x3, BITMAP x1, ICON x6, MENU x1, STRING x1, GROUP_CURSOR x2, GROUP_ICON x3, VERSION x1, MANIFEST x1

## MSVC RTTI type names (8)

```
.?AVfilebuf@@
.?AVifstream@@
.?AVios@@
.?AVistream@@
.?AVofstream@@
.?AVostream@@
.?AVstreambuf@@
.?AVtype_info@@
```
