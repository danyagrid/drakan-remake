# pipeline/tmp/game/system/unwise32.exe

| Field | Value |
|---|---|
| category | retail disc, third-party bundled (online service client / installer) |
| format | PE |
| size | 109056 |
| sha256 | d9c6d64026af54800847bd2f84d2b6edbe1adc12cb7b498167e1404afc3e5e90 |
| machine | x86 (i386) |
| dll | False |
| timestamp | 1997-07-03 13:35:03 UTC |
| linker | 4.20 |
| subsystem | Windows GUI |
| image_base | 0x400000 |
| entry_rva | 0xa900 |
| entry_section | .text |
| packing | none |
| debug | None |

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0xc555 | 0xc600 | 6.263 | 0x60000020 |
| .rdata | 0xe000 | 0x3bd | 0x400 | 4.922 | 0x40000040 |
| .data | 0xf000 | 0x2318 | 0x1e00 | 3.545 | 0xc0000040 |
| .idata | 0x12000 | 0x1284 | 0x1400 | 5.219 | 0xc0000040 |
| .rsrc | 0x14000 | 0x9028 | 0x9200 | 4.025 | 0x40000040 |
| .reloc | 0x1e000 | 0x1788 | 0x1800 | 6.416 | 0x42000040 |

## Imports

- **KERNEL32.dll** (93): GlobalHandle, FindFirstFileA, FindNextFileA, FindClose, GetFileAttributesA, _llseek, RemoveDirectoryA, SetFileAttributesA, GlobalLock, GlobalAlloc, MulDiv, GetLocalTime, MoveFileExA, CreateProcessA, GetVersionExA, FindResourceA, SizeofResource, LoadResource, LockResource, GetWindowsDirectoryA, lstrcatA, _lcreat, _lwrite, _lclose, FreeResource, lstrlenA, lstrcpyA, OpenFile, GetModuleFileNameA, DeleteFileA, WaitForSingleObject, WritePrivateProfileStringA, _lread, GetDriveTypeA, GetSystemDirectoryA, _lopen, GetPrivateProfileStringA, lstrcmpA, lstrcmpiA, GetTempPathA, GetTempFileNameA, CopyFileA, GetPrivateProfileIntA, SetErrorMode, LoadLibraryA, GetProcAddress, FreeLibrary, GlobalFree, GetCPInfo, FreeEnvironmentStringsW, GetEnvironmentStrings, FreeEnvironmentStringsA, UnhandledExceptionFilter, RtlUnwind, ReadFile, WriteFile, GetEnvironmentStringsW, SetFilePointer, WinExec, GetStdHandle, SetHandleCount, SetStdHandle, GetCurrentProcess, TerminateProcess, ExitProcess, GetStringTypeW, GetStringTypeA, LCMapStringW, WideCharToMultiByte, LCMapStringA, MultiByteToWideChar, VirtualAlloc, VirtualFree, HeapCreate, HeapDestroy, GetVersion, GetCommandLineA, GetStartupInfoA, GetModuleHandleA, MoveFileA, GetFullPathNameA, CreateFileA, GetFileType, SetEndOfFile, CloseHandle, HeapAlloc, SetCurrentDirectoryA, GetCurrentDirectoryA, SetEnvironmentVariableA, GetOEMCP, GetACP, GetLastError, HeapFree
- **USER32.dll** (57): SetTimer, KillTimer, LoadCursorA, SetCursor, EnableWindow, GetSysColor, LoadBitmapA, PeekMessageA, SendMessageA, MessageBoxA, DestroyWindow, TranslateMessage, DispatchMessageA, GetMessageA, wsprintfA, ExitWindowsEx, RegisterClassA, LoadIconA, UpdateWindow, ShowWindow, SetWindowTextA, CreateWindowExA, ReleaseDC, InvalidateRect, GetDC, DefWindowProcA, EndPaint, GetClientRect, BeginPaint, PostQuitMessage, EndDialog, MoveWindow, GetWindowRect, SetDlgItemTextA, LoadStringA, GetParent, EnumChildWindows, FindWindowA, DialogBoxParamA, DdeCreateDataHandle, DdeInitializeA, DdeConnect, DdeCreateStringHandleA, DdeClientTransaction, DdeGetData, DdeDisconnect, OemToCharA, SetFocus, FrameRect, GetWindowTextA, GetDlgItem, ScreenToClient, SendDlgItemMessageA, CreateDialogParamA, IsDialogMessageA, DdeUninitialize, DdeFreeDataHandle
- **GDI32.dll** (18): DeleteObject, RealizePalette, SelectPalette, SelectObject, PatBlt, CreateSolidBrush, ExtTextOutA, SetBkColor, DeleteDC, BitBlt, CreateCompatibleDC, GetTextExtentPointA, CreateFontIndirectA, GetObjectA, CreatePalette, CreateFontA, GetDeviceCaps, GetStockObject
- **comdlg32.dll** (1): GetOpenFileNameA
- **ADVAPI32.dll** (16): RegEnumValueA, RegCloseKey, RegQueryValueExA, RegOpenKeyExA, CloseServiceHandle, OpenSCManagerA, RegDeleteKeyA, RegEnumKeyExA, RegDeleteValueA, RegSetValueA, RegSetValueExA, RegEnumKeyA, RegOpenKeyA, DeleteService, ControlService, OpenServiceA

## Exports (UNWISE32.EXE)

- #1 0x2606 _ItemDlg@16
- #2 0x2283 _MainWndProc@16
- #3 0x24c8 _SharedDlg@16

## Resources

BITMAP x1, ICON x1, DIALOG x2, STRING x5, GROUP_ICON x1, 300 x2
