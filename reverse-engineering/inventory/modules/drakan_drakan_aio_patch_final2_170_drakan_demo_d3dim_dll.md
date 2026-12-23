# Drakan/Drakan_AiO_Patch_Final2.170/Drakan Demo/d3dim.dll

| Field | Value |
|---|---|
| category | demo, community-patched (mini AiO) |
| format | PE |
| size | 6144 |
| sha256 | 2170967d2685b620fc791360607cd948e6828fd555e43f53c9c6dc61f3cf80c1 |
| machine | x86 (i386) |
| dll | True |
| timestamp | 2016-06-20 00:29:03 UTC |
| linker | 6.00 |
| subsystem | Windows GUI |
| image_base | 0x10000000 |
| entry_rva | 0x138b |
| entry_section | .text |
| packing | none |
| debug | None |

## Version information

- FileVersion(fixed): 1.0.0.0
- ProductVersion(fixed): 1.0.0.0
- CompanyName: UCyborg
- FileDescription: Direct3D 6 resolution limit remover
- FileVersion: 1, 0, 0, 0
- InternalName: Arokh
- LegalCopyright: Copyright © 2015 UCyborg
- OriginalFilename: d3dim.dll
- ProductName: Arokh
- ProductVersion: 1, 0, 0, 0
- Comments: Removes the artificial resolution limit from Direct3D 6 and below so the width/height can go above 2048 pixels.

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x42e | 0x600 | 4.664 | 0x60000020 |
| .rdata | 0x2000 | 0x2e7 | 0x400 | 3.807 | 0x40000040 |
| .data | 0x3000 | 0x158 | 0x200 | 2.970 | 0xc0000040 |
| .rsrc | 0x4000 | 0x4a0 | 0x600 | 2.707 | 0x40000040 |
| .reloc | 0x5000 | 0xca | 0x200 | 2.170 | 0x42000040 |

## Rich header (product id, build, count)

- 10 / 8047 x4
- 4 / 8047 x2
- 1 / 0 x11
- 93 / 2179 x3
- 48 / 9044 x1
- 6 / 1735 x1
- 4 / 8447 x1

## Imports

- **KERNEL32.dll** (5): VirtualProtect, LoadLibraryA, GetSystemDirectoryA, DisableThreadLibraryCalls, GetProcAddress
- **MSVCRT.dll** (4): free, _initterm, malloc, _adjust_fdiv

## Exports (d3dim.dll)

- #1 0x10b0 D3DFree
- #2 0x1090 D3DMalloc
- #3 0x10a0 D3DRealloc
- #4 0x10c0 Direct3DCreateDevice
- #5 0x10d0 Direct3DCreateTexture
- #6 0x1150 Direct3DGetSWRastZPixFmts
- #7 0x10e0 Direct3DCreate
- #8 0x1140 Direct3D_HALCleanUp
- #9 0x1130 FlushD3DDevices2
- #10 0x1120 FlushD3DDevices
- #11 0x1100 PaletteAssociateNotify
- #12 0x10f0 PaletteUpdateNotify
- #13 0x1110 SurfaceFlipNotify

## Resources

VERSION x1
