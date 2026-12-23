# Drakan/Drakan_AiO_Patch_Final2.170/Drakan/Dragon.rfl

| Field | Value |
|---|---|
| category | community-patched game binary (AiO 2.170, based on 1.445) |
| format | PE |
| size | 1765376 |
| sha256 | cb5afb2177634f916f24198e278569de15d1d43dd3e6593f65ad0a9be0ed7089 |
| machine | x86 (i386) |
| dll | True |
| timestamp | 2000-02-08 02:50:22 UTC |
| linker | 6.00 |
| subsystem | Windows GUI |
| image_base | 0x68700000 |
| entry_rva | 0x163dc0 |
| entry_section | .text |
| packing | none |
| debug | None |

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x173647 | 0x174000 | 6.530 | 0x60000020 |
| .rdata | 0x175000 | 0x8dec | 0x9000 | 4.989 | 0x40000040 |
| .data | 0x17e000 | 0xa6c0 | 0x7000 | 4.796 | 0xc0000040 |
| .data2 | 0x189000 | 0x1000 | 0x0 | 0.000 | 0xc0000080 |
| .rsrc | 0x18a000 | 0x18882 | 0x19000 | 4.787 | 0x40000040 |
| .reloc | 0x1a3000 | 0x10fba | 0x11000 | 6.575 | 0x42000040 |

## Rich header (product id, build, count)

- 12 / 7291 x2
- 10 / 8168 x128
- 11 / 8168 x23
- 14 / 7299 x35
- 19 / 8034 x7
- 1 / 0 x88
- 11 / 8447 x236
- 6 / 1735 x1
- 4 / 8447 x1

## Imports

- **KERNEL32.dll** (76): OutputDebugStringA, FindClose, FindNextFileA, FindFirstFileA, LockResource, GlobalHandle, GetSystemDefaultLCID, GetTickCount, CreateProcessA, CloseHandle, SetFilePointer, ReadFile, CreateFileA, WriteFile, GlobalFree, GlobalLock, GlobalUnlock, GlobalReAlloc, LoadResource, FindResourceA, GetVersion, VirtualAlloc, VirtualFree, SetEnvironmentVariableA, CompareStringW, RtlUnwind, GetTimeZoneInformation, GetSystemTime, GetLocalTime, HeapAlloc, HeapFree, HeapReAlloc, GetLastError, FileTimeToSystemTime, FileTimeToLocalFileTime, GetDriveTypeA, GetCommandLineA, GlobalAlloc, GetProcAddress, GetModuleHandleA, RaiseException, ExitProcess, TerminateProcess, GetCurrentProcess, HeapSize, WideCharToMultiByte, MultiByteToWideChar, LCMapStringA, LCMapStringW, HeapDestroy, HeapCreate, SetEndOfFile, CompareStringA, IsBadWritePtr, GetFullPathNameA, GetCurrentDirectoryA, SetHandleCount, GetStdHandle, GetFileType, GetStartupInfoA, GetModuleFileNameA, FreeEnvironmentStringsA, FreeEnvironmentStringsW, GetEnvironmentStrings, GetEnvironmentStringsW, SetUnhandledExceptionFilter, IsBadReadPtr, IsBadCodePtr, SetStdHandle, FlushFileBuffers, GetStringTypeA, GetStringTypeW, GetCPInfo, GetACP, GetOEMCP, LoadLibraryA
- **USER32.dll** (3): SetRect, wsprintfA, GetAsyncKeyState
- **ADVAPI32.dll** (6): RegQueryValueExA, GetUserNameA, RegOpenKeyExA, RegCreateKeyExA, RegCloseKey, RegSetValueExA

## Exports (Dragon.rfl)

- #1 0x17830 GetRFLInterface
- #2 0x17730 IsObjectLight
- #3 0x17720 RiotDllIdentifier
- #4 0x17700 DllMain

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
