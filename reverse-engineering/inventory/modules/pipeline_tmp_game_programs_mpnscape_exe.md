# pipeline/tmp/game/programs/mpnscape.exe

| Field | Value |
|---|---|
| category | retail disc, third-party bundled (online service client / installer) |
| format | PE |
| size | 26624 |
| sha256 | a14d0e84ea3f99440ac44f1c51e81ce0567290b9034de171b803f6d0b2e4e958 |
| machine | x86 (i386) |
| dll | False |
| timestamp | 1996-08-02 20:58:59 UTC |
| linker | 4.20 |
| subsystem | Windows GUI |
| image_base | 0x400000 |
| entry_rva | 0x1840 |
| entry_section | .text |
| packing | none |
| debug | None |

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x3f30 | 0x4000 | 6.413 | 0x60000020 |
| .rdata | 0x5000 | 0x3b7 | 0x400 | 4.913 | 0x40000040 |
| .data | 0x6000 | 0x25f4 | 0x1400 | 1.504 | 0xc0000040 |
| .idata | 0x9000 | 0x564 | 0x600 | 4.655 | 0xc0000040 |
| .reloc | 0xa000 | 0x5ee | 0x600 | 4.916 | 0x42000040 |

## Imports

- **KERNEL32.dll** (44): GetWindowsDirectoryA, CloseHandle, WaitForSingleObject, CreateProcessA, GetModuleFileNameA, GetCPInfo, GetACP, GetModuleHandleA, GetStartupInfoA, GetCommandLineA, GetVersion, HeapReAlloc, HeapAlloc, HeapFree, ExitProcess, TerminateProcess, GetCurrentProcess, WideCharToMultiByte, RtlUnwind, UnhandledExceptionFilter, GetFileAttributesA, FreeEnvironmentStringsA, MultiByteToWideChar, GetEnvironmentStrings, FreeEnvironmentStringsW, GetEnvironmentStringsW, VirtualAlloc, GetOEMCP, SetHandleCount, GetFileType, GetStdHandle, HeapDestroy, HeapCreate, VirtualFree, WriteFile, SetStdHandle, FlushFileBuffers, CompareStringA, CompareStringW, SetEnvironmentVariableA, GetProcAddress, LoadLibraryA, GetLastError, SetFilePointer
- **USER32.dll** (1): MessageBoxA
- **ADVAPI32.dll** (3): RegOpenKeyExA, RegQueryValueExA, RegCloseKey
