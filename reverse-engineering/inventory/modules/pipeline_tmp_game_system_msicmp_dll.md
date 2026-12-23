# pipeline/tmp/game/system/msicmp.dll

| Field | Value |
|---|---|
| category | retail disc, third-party bundled (online service client / installer) |
| format | PE |
| size | 4096 |
| sha256 | 66104882dbf97a7ab43818bf1ffc0b4225ce74f32dee6d0e11a73db4426624a0 |
| machine | x86 (i386) |
| dll | True |
| timestamp | 1998-12-09 02:59:43 UTC |
| linker | 4.20 |
| subsystem | Windows GUI |
| image_base | 0x10000000 |
| entry_rva | 0x1250 |
| entry_section | .text |
| packing | none |
| debug | None |

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x343 | 0x400 | 5.079 | 0x60000020 |
| .rdata | 0x2000 | 0x9c | 0x200 | 1.651 | 0x40000040 |
| .data | 0x3000 | 0x2c | 0x200 | -0.000 | 0xc0000040 |
| .idata | 0x4000 | 0x18c | 0x200 | 3.492 | 0xc0000040 |
| .reloc | 0x5000 | 0xae | 0x200 | 1.476 | 0x42000040 |

## Imports

- **ICMP.dll** (3): IcmpCloseHandle, IcmpSendEcho, IcmpCreateFile
- **MSVCRT.dll** (4): free, _initterm, _adjust_fdiv, malloc
- **KERNEL32.dll** (4): DisableThreadLibraryCalls, GlobalAlloc, GlobalFree, GetVersion

## Exports (MSICMP.dll)

- #1 0x1006 IcmpFree
- #2 0x1000 IcmpInit
- #3 0x1007 IcmpPing
