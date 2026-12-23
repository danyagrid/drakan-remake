# pipeline/tmp/game/system/mpreal.dll

| Field | Value |
|---|---|
| category | retail disc, third-party bundled (online service client / installer) |
| format | PE |
| size | 279552 |
| sha256 | 8a68e01d823905961212ae48c2ce0b17da8dd1a0f4180ef9e4c3862d9e9f963f |
| machine | x86 (i386) |
| dll | True |
| timestamp | 1998-10-27 03:24:25 UTC |
| linker | 4.20 |
| subsystem | Windows GUI |
| image_base | 0x10000000 |
| entry_rva | 0xe4b0 |
| entry_section | .text |
| packing | none |
| debug | None |

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x35bd0 | 0x35c00 | 6.551 | 0x60000020 |
| .rdata | 0x37000 | 0x17c1 | 0x1800 | 5.409 | 0x40000040 |
| .data | 0x39000 | 0x2f220 | 0x8400 | 5.082 | 0xc0000040 |
| .idata | 0x69000 | 0x114a | 0x1200 | 5.349 | 0xc0000040 |
| .reloc | 0x6b000 | 0x34b6 | 0x3600 | 6.484 | 0x42000040 |

## Imports

- **ADVAPI32.dll** (9): RegEnumValueA, RegOpenKeyExA, RegQueryValueExA, RegSetValueExA, RegCreateKeyExA, RegEnumKeyA, RegDeleteValueA, RegDeleteKeyA, RegCloseKey
- **KERNEL32.dll** (62): CloseHandle, CreateMutexA, ResetEvent, CreateEventA, MoveFileA, DeleteFileA, GetCurrentProcessId, SetEvent, WaitForSingleObject, ReleaseMutex, GetFileAttributesA, SetFileAttributesA, WritePrivateProfileStringA, GetPrivateProfileStringA, GetCurrentDirectoryA, OutputDebugStringA, MultiByteToWideChar, GetVolumeInformationA, SearchPathA, GetSystemDirectoryA, GlobalUnlock, DebugBreak, GetDiskFreeSpaceA, GetLastError, GetStdHandle, GetExitCodeProcess, FindFirstFileA, CreateDirectoryA, CopyFileA, FindNextFileA, FindClose, RemoveDirectoryA, SetCurrentDirectoryA, GlobalLock, GetFileInformationByHandle, FileTimeToLocalFileTime, FileTimeToDosDateTime, DosDateTimeToFileTime, LocalFileTimeToFileTime, SetFileTime, MoveFileExA, GetWindowsDirectoryA, GetShortPathNameA, GetTempPathA, GetTempFileNameA, GetModuleHandleA, GetModuleFileNameA, CreateFileA, LoadLibraryA, GetProcAddress, FreeLibrary, DisableThreadLibraryCalls, Sleep, GetVersion, GlobalAlloc, GlobalFree, CreateProcessA, GetDriveTypeA, GetLogicalDrives, GetEnvironmentVariableA, GetFullPathNameA, GetVersionExA
- **USER32.dll** (9): OpenClipboard, GetSystemMetrics, EmptyClipboard, SetClipboardData, MessageBoxA, GetClipboardData, CloseClipboard, MessageBeep, ExitWindowsEx
- **WINMM.dll** (2): timeGetTime, #2
- **MSVCRT.dll** (78): fwrite, _unlink, fclose, fopen, _adjust_fdiv, _initterm, calloc, fputc, fseek, fflush, memcpy, fread, _fdopen, fprintf, ftell, strncat, realloc, strchr, strncpy, tolower, _stat, sprintf, time, srand, _endthreadex, atoi, _beginthreadex, _errno, memset, malloc, strcmp, _strdup, free, __p___mb_cur_max, _isctype, __p__pctype, strcat, strcpy, strlen, _stricmp, _putenv, longjmp, _setjmp3, puts, _sys_errlist, _except_handler3, _utime, rand, localtime, strftime, _mkdir, _lseek, toupper, strcspn, _setmode, _isatty, setvbuf, fputs, fgetc, _strnicmp, clock, _msize, exit, getenv, rename, _fullpath, printf, _read, __p__iob, _tempnam, _open, _fstat, _close, _write, strrchr, strncmp, abs, strtol
- **comdlg32.dll** (2): GetSaveFileNameA, GetOpenFileNameA
- **ole32.dll** (3): OleUninitialize, OleInitialize, CoCreateInstance
- **SHELL32.dll** (3): SHGetMalloc, SHGetPathFromIDListA, SHBrowseForFolderA
- **VERSION.dll** (3): GetFileVersionInfoA, GetFileVersionInfoSizeA, VerQueryValueA
- **WSOCK32.dll** (15): #11, #51, #52, #23, #9, #4, #111, #3, #115, #6, #19, #16, #116, #10, #15

## Exports (mpics.dll)

- #1 0x29b6 ICSInitialize
- #2 0x2aa0 ICSShutdown
- #3 0x19f5 ICSCreateHandle
- #4 0x207d ICSDestroyHandle
- #5 0x2132 ICSStart
- #6 0x2152 ICSStartVaList
- #7 0x297f ICSRequestStop
- #8 0x2992 ICSStop
- #9 0x1606 ICSStateGetState
- #10 0x1644 ICSStateGetNumber
- #11 0x1687 ICSStateGetString
- #12 0x16d6 ICSStateGetEvent
- #13 0x182b ICSStateSetString
- #14 0x17c4 ICSStateSetNumber
- #15 0x198a ICSStateSetEvent
- #16 0x2124 ICSFree
- #17 0x2ab7 ICSGetWebIniString
- #18 0x2b09 ICSGetLocalIniString
- #19 0x2b5b ICSSetLocalIniString
- #20 0x7362 ICSTerminate
