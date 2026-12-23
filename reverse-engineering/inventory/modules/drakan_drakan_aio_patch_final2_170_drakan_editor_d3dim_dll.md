# Drakan/Drakan_AiO_Patch_Final2.170/Drakan/Editor/d3dim.dll

| Field | Value |
|---|---|
| category | official editing tools, community-patched (AiO 2.170) |
| format | PE |
| size | 6144 |
| sha256 | e231abb41207d958f7a5538e8eeab59afaa74d08fad2284b3d215e952ab9e2e4 |
| machine | x86 (i386) |
| dll | True |
| timestamp | 2017-03-28 08:36:28 UTC |
| linker | 6.00 |
| subsystem | Windows GUI |
| image_base | 0x6a300000 |
| entry_rva | 0x137b |
| entry_section | .text |
| packing | none |
| debug | None |

## Version information

- FileVersion(fixed): 1.0.0.0
- ProductVersion(fixed): 1.0.0.0
- CompanyName: UCyborg
- FileDescription: Direct3D 6 resolution limit remover
- FileVersion: 1, 0, 0, 0
- InternalName: d3dim.dll
- LegalCopyright: Copyright © 2016 UCyborg
- OriginalFilename: d3dim.dll
- ProductName: Direct3D 6 resolution limit remover
- ProductVersion: 1, 0, 0, 0
- Comments: Removes the artificial resolution limit from Direct3D 6 and below so the width/height can go above 2048 pixels.

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x41e | 0x600 | 4.743 | 0x60000020 |
| .rdata | 0x2000 | 0x2f7 | 0x400 | 3.896 | 0x40000040 |
| .data | 0x3000 | 0x158 | 0x200 | 2.970 | 0xc0000040 |
| .rsrc | 0x4000 | 0x470 | 0x600 | 2.611 | 0x40000040 |
| .reloc | 0x5000 | 0xce | 0x200 | 2.179 | 0x42000040 |

## Rich header (product id, build, count)

- 10 / 8047 x4
- 4 / 8047 x2
- 1 / 0 x12
- 93 / 2179 x3
- 48 / 9044 x1
- 6 / 1735 x1
- 4 / 8447 x1

## Imports

- **KERNEL32.dll** (5): VirtualProtect, LoadLibraryA, GetSystemDirectoryA, DisableThreadLibraryCalls, GetProcAddress
- **MSVCRT.dll** (5): memchr, free, _initterm, malloc, _adjust_fdiv

## Exports (d3dim.dll)

- #1 0x10a0 D3DFree
- #2 0x1080 D3DMalloc
- #3 0x1090 D3DRealloc
- #4 0x10b0 Direct3DCreateDevice
- #5 0x10c0 Direct3DCreateTexture
- #6 0x1140 Direct3DGetSWRastZPixFmts
- #7 0x10d0 Direct3DCreate
- #8 0x1130 Direct3D_HALCleanUp
- #9 0x1120 FlushD3DDevices2
- #10 0x1110 FlushD3DDevices
- #11 0x10f0 PaletteAssociateNotify
- #12 0x10e0 PaletteUpdateNotify
- #13 0x1100 SurfaceFlipNotify

## Resources

VERSION x1
