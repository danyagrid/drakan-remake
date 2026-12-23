# Drakan/Drakan_AiO_Patch_Final2.170/Drakan/Editor/Control.rfl

| Field | Value |
|---|---|
| category | official editing tools, community-patched (AiO 2.170) |
| format | PE |
| size | 57344 |
| sha256 | c59d41b25f7d56fd1e293f701943c3672b43e148f87c47b29a70196b5fc5dff0 |
| machine | x86 (i386) |
| dll | True |
| timestamp | 1999-10-08 02:00:47 UTC |
| linker | 6.00 |
| subsystem | Windows GUI |
| image_base | 0x65300000 |
| entry_rva | 0x48a3 |
| entry_section | .text |
| packing | none |
| debug | None |

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x995c | 0xa000 | 6.676 | 0x60000020 |
| .rdata | 0xb000 | 0xbec | 0x1000 | 4.390 | 0x40000040 |
| .data | 0xc000 | 0x23c0 | 0x1000 | 3.379 | 0xc0000040 |
| .reloc | 0xf000 | 0xa92 | 0x1000 | 4.320 | 0x42000040 |

## Rich header (product id, build, count)

- 11 / 8168 x1
- 14 / 7299 x16
- 10 / 8168 x66
- 19 / 8034 x5
- 1 / 0 x52
- 11 / 8447 x11
- 4 / 8447 x1

## Imports

- **KERNEL32.dll** (47): GetFileType, GlobalAlloc, GlobalFree, GlobalUnlock, GlobalHandle, FreeEnvironmentStringsA, GetModuleFileNameA, CloseHandle, FlushFileBuffers, GetCommandLineA, GetVersion, GetProcAddress, GetModuleHandleA, RaiseException, HeapReAlloc, HeapAlloc, ExitProcess, TerminateProcess, GetCurrentProcess, HeapSize, HeapDestroy, HeapCreate, VirtualFree, HeapFree, SetHandleCount, GetStdHandle, GlobalLock, GetStartupInfoA, SetStdHandle, RtlUnwind, FreeEnvironmentStringsW, WideCharToMultiByte, GetEnvironmentStrings, GetEnvironmentStringsW, WriteFile, VirtualAlloc, GetLastError, SetFilePointer, GetCPInfo, GetACP, GetOEMCP, LoadLibraryA, MultiByteToWideChar, GetStringTypeA, GetStringTypeW, LCMapStringA, LCMapStringW
- **USER32.dll** (3): SetRect, RedrawWindow, PostMessageA

## Exports (Control.rfl)

- #1 0x22e0 GetRFLInterface
- #2 0x22c0 RiotDllIdentifier
- #3 0x22a0 DllMain
