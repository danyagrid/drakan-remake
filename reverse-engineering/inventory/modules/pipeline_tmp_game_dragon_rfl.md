# pipeline/tmp/game/dragon.rfl

| Field | Value |
|---|---|
| category | retail original (disc image, extracted by the pipeline) |
| format | PE |
| size | 1724416 |
| sha256 | 9b6496b65e962cf35dd1e18f424f2c8af08ceade78331dcc0b6da332ce844ac3 |
| machine | x86 (i386) |
| dll | True |
| timestamp | 1999-08-03 04:29:23 UTC |
| linker | 6.00 |
| subsystem | Windows GUI |
| image_base | 0x10000000 |
| entry_rva | 0x159368 |
| entry_section | .text |
| packing | none |
| debug | None |

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x168ae0 | 0x169000 | 6.543 | 0x60000020 |
| .rdata | 0x16a000 | 0x9de3 | 0xa000 | 4.675 | 0x40000040 |
| .data | 0x174000 | 0x9be8 | 0x7000 | 4.571 | 0xc0000040 |
| .rsrc | 0x17e000 | 0x18140 | 0x19000 | 4.720 | 0x40000040 |
| .reloc | 0x197000 | 0x107d2 | 0x11000 | 6.474 | 0x42000040 |

## Rich header (product id, build, count)

- 12 / 7291 x2
- 10 / 8168 x128
- 14 / 7299 x34
- 19 / 8034 x7
- 1 / 0 x89
- 11 / 8168 x24
- 11 / 8447 x223
- 6 / 1735 x1
- 4 / 8447 x1

## Imports

- **KERNEL32.dll** (77): OutputDebugStringA, FindClose, FindNextFileA, FindFirstFileA, LockResource, GlobalAlloc, GetSystemDefaultLCID, GetTickCount, CreateProcessA, CloseHandle, SetFilePointer, ReadFile, CreateFileA, WriteFile, GlobalReAlloc, GlobalUnlock, GlobalLock, GlobalHandle, LoadResource, FindResourceA, RaiseException, HeapDestroy, CompareStringW, CompareStringA, RtlUnwind, GetTimeZoneInformation, GetSystemTime, GetLocalTime, GetLastError, DeleteFileA, FileTimeToSystemTime, FileTimeToLocalFileTime, GetDriveTypeA, GetCommandLineA, GetVersion, GetProcAddress, GetModuleHandleA, GlobalFree, HeapReAlloc, HeapAlloc, ExitProcess, TerminateProcess, GetCurrentProcess, HeapSize, HeapFree, WideCharToMultiByte, MultiByteToWideChar, LCMapStringA, LCMapStringW, GetFullPathNameA, GetCurrentDirectoryA, IsBadWritePtr, SetEnvironmentVariableA, HeapCreate, VirtualFree, SetHandleCount, GetStdHandle, GetFileType, GetStartupInfoA, GetModuleFileNameA, FreeEnvironmentStringsA, FreeEnvironmentStringsW, GetEnvironmentStrings, GetEnvironmentStringsW, VirtualAlloc, FlushFileBuffers, SetUnhandledExceptionFilter, IsBadReadPtr, IsBadCodePtr, GetStringTypeA, GetStringTypeW, SetStdHandle, GetCPInfo, GetACP, GetOEMCP, LoadLibraryA, SetEndOfFile
- **USER32.dll** (3): SetRect, wsprintfA, GetAsyncKeyState
- **ADVAPI32.dll** (6): RegQueryValueExA, GetUserNameA, RegOpenKeyExA, RegCreateKeyExA, RegCloseKey, RegSetValueExA

## Exports (Dragon.rfl)

- #1 0x15650 GetRFLInterface
- #2 0x15560 IsObjectLight
- #3 0x15550 RiotDllIdentifier
- #4 0x15530 DllMain

## Resources

named x3, BITMAP x1, DIALOG x25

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
