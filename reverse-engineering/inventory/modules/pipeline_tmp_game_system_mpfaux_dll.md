# pipeline/tmp/game/system/mpfaux.dll

| Field | Value |
|---|---|
| category | retail disc, third-party bundled (online service client / installer) |
| format | PE |
| size | 120320 |
| sha256 | 32c24c813194a98a0220202f4fa71f918fc3f8bbd5b4c989a03dbc2e5bc234c6 |
| machine | x86 (i386) |
| dll | True |
| timestamp | 1998-09-17 02:39:25 UTC |
| linker | 4.20 |
| subsystem | Windows GUI |
| image_base | 0x10000000 |
| entry_rva | 0x7030 |
| entry_section | .text |
| packing | none |
| debug | None |

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x15085 | 0x15200 | 6.582 | 0x60000020 |
| .rdata | 0x17000 | 0x1ed2 | 0x2000 | 5.583 | 0x40000040 |
| .data | 0x19000 | 0x578c | 0x4000 | 3.253 | 0xc0000040 |
| .idata | 0x1f000 | 0xa82 | 0xc00 | 4.910 | 0xc0000040 |
| .reloc | 0x20000 | 0x12dc | 0x1400 | 5.946 | 0x42000040 |

## Imports

- **WINMM.dll** (1): timeGetTime
- **WSOCK32.dll** (11): #9, #23, #19, #116, #115, #16, #10, #52, #4, #3, #51
- **KERNEL32.dll** (85): ExitProcess, HeapCreate, HeapDestroy, CreateProcessA, GetEnvironmentVariableA, SetEnvironmentVariableA, CompareStringW, SetFileAttributesA, GetFileAttributesA, ReleaseMutex, WaitForSingleObject, SetEvent, ResetEvent, CreateEventA, CreateMutexA, CloseHandle, GetPrivateProfileStringA, WritePrivateProfileStringA, MoveFileA, GetStringTypeW, WriteFile, ReadFile, SetEndOfFile, GetLocaleInfoW, HeapReAlloc, HeapAlloc, HeapFree, GetLastError, DeleteFileA, CreateThread, GetCurrentThreadId, TlsSetValue, ExitThread, GetTimeZoneInformation, GetSystemTime, GetLocalTime, FindClose, FileTimeToSystemTime, FileTimeToLocalFileTime, GetDriveTypeA, FindFirstFileA, GetCommandLineA, GetProcAddress, GetModuleHandleA, GetVersion, InitializeCriticalSection, DeleteCriticalSection, EnterCriticalSection, LeaveCriticalSection, GetLocaleInfoA, CompareStringA, LoadLibraryA, CreateFileA, VirtualFree, VirtualAlloc, FlushFileBuffers, GetStringTypeA, WideCharToMultiByte, SetHandleCount, MultiByteToWideChar, TlsAlloc, TlsFree, SetLastError, TlsGetValue, RtlUnwind, TerminateProcess, GetCurrentProcess, UnhandledExceptionFilter, GetFullPathNameA, GetCurrentDirectoryA, LCMapStringA, LCMapStringW, FreeEnvironmentStringsA, GetFileType, GetStdHandle, GetStartupInfoA, GetModuleFileNameA, GetCPInfo, GetACP, GetOEMCP, SetFilePointer, GetEnvironmentStrings, FreeEnvironmentStringsW, GetEnvironmentStringsW, SetStdHandle
- **USER32.dll** (1): MessageBoxA
- **ADVAPI32.dll** (5): RegSetValueExA, RegQueryValueExA, RegEnumValueA, RegOpenKeyExA, RegCloseKey

## Exports (MpFaux.dll)

- #1 0x33fc ICSInitialize
- #2 0x34e5 ICSShutdown
- #3 0x244e ICSCreateHandle
- #4 0x2ad6 ICSDestroyHandle
- #5 0x2b8a ICSStart
- #6 0x2baa ICSStartVaList
- #7 0x33c5 ICSRequestStop
- #8 0x33d8 ICSStop
- #9 0x2062 ICSStateGetState
- #10 0x20a0 ICSStateGetNumber
- #11 0x20e3 ICSStateGetString
- #12 0x2131 ICSStateGetEvent
- #13 0x2286 ICSStateSetString
- #14 0x221f ICSStateSetNumber
- #15 0x23e3 ICSStateSetEvent
- #16 0x2b7d ICSFree
- #17 0x34fc ICSGetWebIniString
- #18 0x354e ICSGetLocalIniString
- #19 0x35a0 ICSSetLocalIniString
- #20 0x4620 ICSTerminate
