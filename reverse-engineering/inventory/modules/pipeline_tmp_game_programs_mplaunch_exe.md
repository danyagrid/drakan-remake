# pipeline/tmp/game/programs/mplaunch.exe

| Field | Value |
|---|---|
| category | retail disc, third-party bundled (online service client / installer) |
| format | PE |
| size | 99328 |
| sha256 | 29dcf9b048056bf1300dabe10d56030be4a2b64921733ce3b9924d96a254e84e |
| machine | x86 (i386) |
| dll | False |
| timestamp | 1998-10-22 08:42:47 UTC |
| linker | 4.20 |
| subsystem | Windows GUI |
| image_base | 0x400000 |
| entry_rva | 0x7950 |
| entry_section | .text |
| packing | none |
| debug | None |

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0xf936 | 0xfa00 | 6.408 | 0x60000020 |
| .rdata | 0x11000 | 0xbc8 | 0xc00 | 4.886 | 0x40000040 |
| .data | 0x12000 | 0x4ea0 | 0x3800 | 3.355 | 0xc0000040 |
| .idata | 0x17000 | 0xe46 | 0x1000 | 5.002 | 0xc0000040 |
| .rsrc | 0x18000 | 0x1a40 | 0x1c00 | 3.785 | 0x40000040 |
| .reloc | 0x1a000 | 0x15aa | 0x1600 | 6.123 | 0x42000040 |

## Imports

- **KERNEL32.dll** (83): LoadLibraryA, CreateMutexA, GetLastError, SetEnvironmentVariableA, GetFileAttributesA, GetModuleFileNameA, GetSystemTimeAsFileTime, SetLastError, Sleep, GetProcAddress, WaitForSingleObject, SetEvent, ResetEvent, CreateEventA, WaitForMultipleObjects, CloseHandle, GetEnvironmentVariableA, ReleaseMutex, SearchPathA, GetStartupInfoA, GetCommandLineA, GetModuleHandleA, HeapSize, GetLocaleInfoW, GetLocaleInfoA, ReadFile, SetEndOfFile, SetStdHandle, CreateFileA, LCMapStringW, LCMapStringA, IsBadCodePtr, IsBadWritePtr, IsBadReadPtr, SetUnhandledExceptionFilter, SetFilePointer, GetStringTypeW, GetStringTypeA, GetStdHandle, GetFileType, SetHandleCount, GetOEMCP, GetACP, GetCPInfo, WideCharToMultiByte, GetEnvironmentStringsW, FreeEnvironmentStringsW, GetEnvironmentStrings, MultiByteToWideChar, FreeEnvironmentStringsA, WriteFile, GetTickCount, FlushFileBuffers, CompareStringW, CompareStringA, CreateProcessA, ExitProcess, TerminateProcess, GetCurrentProcess, ResumeThread, CreateThread, TlsSetValue, ExitThread, GetCurrentThreadId, HeapFree, RtlUnwind, GetTimeZoneInformation, GetSystemTime, GetLocalTime, VirtualFree, VirtualAlloc, GetVersion, HeapReAlloc, HeapAlloc, InitializeCriticalSection, DeleteCriticalSection, EnterCriticalSection, LeaveCriticalSection, TlsAlloc, TlsGetValue, UnhandledExceptionFilter, HeapDestroy, HeapCreate
- **USER32.dll** (37): FillRect, MessageBoxA, CopyRect, ScreenToClient, FindWindowA, SendMessageA, EndDialog, GetDlgItem, SetWindowTextA, DialogBoxParamA, GetMessageA, DispatchMessageA, TranslateMessage, ShowWindow, DrawTextA, OffsetRect, ReleaseDC, SetRect, GetDC, MoveWindow, SetForegroundWindow, InvalidateRect, LoadIconA, LoadCursorA, RegisterClassExA, CreateDialogParamA, PostQuitMessage, GetWindowLongA, SetWindowLongA, DefWindowProcA, GetClientRect, GetWindowDC, GetSystemMetrics, GetWindowRect, GetWindowTextA, InflateRect, ExitWindowsEx
- **GDI32.dll** (11): SelectObject, GetStockObject, SetBkMode, LineTo, SetTextColor, DeleteObject, SetBkColor, CreateBrushIndirect, CreateFontA, CreatePen, MoveToEx
- **ADVAPI32.dll** (6): RegQueryValueExA, RegCloseKey, RegSetValueExA, RegOpenKeyExA, RegDeleteValueA, RegEnumValueA
- **WINMM.dll** (1): timeGetTime

## Resources

ICON x5, DIALOG x3, GROUP_ICON x3
