# Drakan/Drakan_AiO_Patch_Final2.170/Drakan Demo/Dragon.rfl

| Field | Value |
|---|---|
| category | demo, community-patched (mini AiO) |
| format | PE |
| size | 1609728 |
| sha256 | 64d2398fdb5ffafbfa484fe95a3065e938f4eafa42b6e3f9b59e1eb60a66e544 |
| machine | x86 (i386) |
| dll | True |
| timestamp | 1999-05-23 23:10:34 UTC |
| linker | 6.00 |
| subsystem | Windows GUI |
| image_base | 0x10000000 |
| entry_rva | 0x13db36 |
| entry_section | .text |
| packing | none |
| debug | None |

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x14d340 | 0x14e000 | 6.506 | 0x60000020 |
| .rdata | 0x14f000 | 0x9aa3 | 0xa000 | 4.638 | 0x40000040 |
| .data | 0x159000 | 0x8cc8 | 0x6000 | 4.830 | 0xc0000040 |
| .rsrc | 0x162000 | 0x182b8 | 0x19000 | 4.719 | 0x40000040 |
| .reloc | 0x17b000 | 0xf17c | 0x10000 | 6.348 | 0x42000040 |
| .data2 | 0x18b000 | 0x1000 | 0x1000 | -0.000 | 0xc0000040 |

## Rich header (product id, build, count)

- 12 / 7291 x1
- 10 / 8168 x126
- 14 / 7299 x34
- 19 / 8034 x7
- 1 / 0 x89
- 11 / 8168 x237
- 6 / 1720 x1
- 4 / 8168 x1

## Imports

- **KERNEL32.dll** (76): GetTickCount, OutputDebugStringA, FindClose, FindNextFileA, FindFirstFileA, LockResource, GlobalReAlloc, GlobalLock, GlobalAlloc, CreateProcessA, CloseHandle, SetFilePointer, ReadFile, CreateFileA, WriteFile, GlobalHandle, GlobalUnlock, FindResourceA, LoadResource, RaiseException, GetCurrentDirectoryA, GetFullPathNameA, SetEnvironmentVariableA, CompareStringW, CompareStringA, SetEndOfFile, RtlUnwind, GetTimeZoneInformation, GetSystemTime, GetLocalTime, GetLastError, DeleteFileA, FileTimeToSystemTime, FileTimeToLocalFileTime, GetDriveTypeA, GetCommandLineA, GetVersion, GetProcAddress, GetModuleHandleA, GlobalFree, HeapReAlloc, HeapAlloc, ExitProcess, TerminateProcess, GetCurrentProcess, HeapSize, HeapFree, WideCharToMultiByte, MultiByteToWideChar, LCMapStringA, LCMapStringW, GetEnvironmentStringsW, HeapDestroy, HeapCreate, VirtualFree, SetHandleCount, GetStdHandle, GetFileType, GetStartupInfoA, GetModuleFileNameA, FreeEnvironmentStringsA, FreeEnvironmentStringsW, GetEnvironmentStrings, GetStringTypeW, VirtualAlloc, IsBadWritePtr, SetUnhandledExceptionFilter, IsBadReadPtr, IsBadCodePtr, GetStringTypeA, GetCPInfo, GetACP, GetOEMCP, SetStdHandle, FlushFileBuffers, LoadLibraryA
- **USER32.dll** (6): SetRect, wsprintfA, GetAsyncKeyState, SetWindowPos, GetWindowRect, PostMessageA
- **ADVAPI32.dll** (4): GetUserNameA, RegCloseKey, RegQueryValueExA, RegOpenKeyExA

## Exports (Dragon.rfl)

- #1 0x127f0 GetRFLInterface
- #2 0x12700 IsObjectLight
- #3 0x126f0 RiotDllIdentifier
- #4 0x126d0 DllMain

## Resources

named x3, BITMAP x1, DIALOG x32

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
