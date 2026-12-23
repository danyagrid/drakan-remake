# Drakan/Drakan_AiO_Patch_Final2.170/Drakan Demo/dinput.dll

| Field | Value |
|---|---|
| category | demo, community-patched (mini AiO) |
| format | PE |
| size | 19968 |
| sha256 | 0bd7f531d1900e8c3af284799f1671fb8187cb4f6a00036a68613febcaee714e |
| machine | x86 (i386) |
| dll | True |
| timestamp | 2016-07-31 07:55:13 UTC |
| linker | 6.00 |
| subsystem | Windows GUI |
| image_base | 0x10000000 |
| entry_rva | 0x2edb |
| entry_section | .text |
| packing | none |
| debug | None |

## Version information

- FileVersion(fixed): 1.0.0.0
- ProductVersion(fixed): 1.0.0.0
- CompanyName: UCyborg
- FileDescription: Drakan: OOTF Patch Library
- FileVersion: 1, 0, 0, 0
- InternalName: Arokh
- LegalCopyright: Copyright © 2016 UCyborg
- OriginalFilename: dinput.dll
- ProductName: Arokh
- ProductVersion: 1, 0, 0, 0
- Comments: Implements compatibility and server browser fixes for Drakan: Order of the Flame.

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x1f90 | 0x2000 | 6.143 | 0x60000020 |
| .rdata | 0x3000 | 0x15d0 | 0x1600 | 4.458 | 0x40000040 |
| .data | 0x5000 | 0x668 | 0x400 | 4.139 | 0xc0000040 |
| .rsrc | 0x6000 | 0x458 | 0x600 | 2.542 | 0x40000040 |
| .reloc | 0x7000 | 0x810 | 0xa00 | 4.953 | 0x42000040 |

## Rich header (product id, build, count)

- 14 / 7299 x1
- 10 / 8047 x4
- 4 / 8047 x2
- 19 / 8034 x2
- 29 / 9254 x2
- 93 / 2179 x7
- 1 / 0 x44
- 48 / 9044 x1
- 6 / 1735 x1
- 4 / 8447 x1

## Imports

- **KERNEL32.dll** (14): FreeLibrary, GetPrivateProfileIntA, GetModuleFileNameA, GetModuleHandleA, GetProcAddress, GetPrivateProfileStringA, DisableThreadLibraryCalls, GetCurrentProcess, FlushInstructionCache, SetLastError, VirtualProtect, WritePrivateProfileStringA, GetSystemDirectoryA, LoadLibraryA
- **USER32.dll** (6): ShowWindow, CreateWindowExA, SetWindowLongA, GetSystemMetrics, AdjustWindowRectEx, SetWindowPos
- **ADVAPI32.dll** (1): RegSetValueExA
- **DDRAW.dll** (1): DirectDrawCreate
- **MSVCRT.dll** (13): sprintf, qsort, strchr, atof, strrchr, ??3@YAXPAX@Z, ??2@YAPAXI@Z, strstr, memcpy, free, _initterm, malloc, _adjust_fdiv

## Exports (dinput.dll)

- #1 0x1760 DirectInputCreateA

## Resources

VERSION x1
