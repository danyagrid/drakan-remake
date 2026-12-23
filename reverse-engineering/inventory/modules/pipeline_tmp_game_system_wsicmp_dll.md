# pipeline/tmp/game/system/wsicmp.dll

| Field | Value |
|---|---|
| category | retail disc, third-party bundled (online service client / installer) |
| format | PE |
| size | 5632 |
| sha256 | 5689a16adc870b77d68bf59a0f94fc332f9a318c64f3da6f2f71c2764fc47f52 |
| machine | x86 (i386) |
| dll | True |
| timestamp | 1998-12-09 02:59:48 UTC |
| linker | 4.20 |
| subsystem | Windows GUI |
| image_base | 0x10000000 |
| entry_rva | 0x1600 |
| entry_section | .text |
| packing | none |
| debug | None |

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x6f3 | 0x800 | 5.553 | 0x60000020 |
| .rdata | 0x2000 | 0x9c | 0x200 | 1.654 | 0x40000040 |
| .data | 0x3000 | 0x3c | 0x200 | -0.000 | 0xc0000040 |
| .idata | 0x4000 | 0x210 | 0x400 | 2.685 | 0xc0000040 |
| .reloc | 0x5000 | 0x108 | 0x200 | 2.527 | 0x42000040 |

## Imports

- **KERNEL32.dll** (8): GetCurrentProcessId, GetTickCount, QueryPerformanceCounter, QueryPerformanceFrequency, GetVersion, GlobalAlloc, GlobalFree, DisableThreadLibraryCalls
- **WS2_32.dll** (8): #20, #21, #116, #23, #17, #111, #3, #115
- **MSVCRT.dll** (5): memset, _adjust_fdiv, free, malloc, _initterm

## Exports (WSICMP.dll)

- #1 0x1039 IcmpFree
- #2 0x1000 IcmpInit
- #3 0x103f IcmpPing
