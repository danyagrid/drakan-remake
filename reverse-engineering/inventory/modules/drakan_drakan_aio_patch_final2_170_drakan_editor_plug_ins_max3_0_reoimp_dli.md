# Drakan/Drakan_AiO_Patch_Final2.170/Drakan/Editor/plug-ins/Max3.0/Reoimp.dli

| Field | Value |
|---|---|
| category | official editing tools, community-patched (AiO 2.170) |
| format | PE |
| size | 28672 |
| sha256 | 15b6b26f78bec5cec367e9cf9d6d54d73f8ce07bfea814e647d26e45f63e0013 |
| machine | x86 (i386) |
| dll | True |
| timestamp | 1999-08-03 23:59:47 UTC |
| linker | 6.00 |
| subsystem | Windows GUI |
| image_base | 0x10000000 |
| entry_rva | 0x2d51 |
| entry_section | .text |
| packing | none |
| debug | None |

## Version information

- FileVersion(fixed): 2.0.0.0
- ProductVersion(fixed): 2.0.0.0
- CompanyName: Surreal Software
- FileDescription: Reoimp
- FileVersion: 2.0
- InternalName: Reoimp
- LegalCopyright: Copyright © 1997 Surreal Software
- OriginalFilename: Reoimp.dli
- ProductName: Surreal Reoimp
- ProductVersion: 2.0
- Comments: BCompanyName

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x1ebc | 0x2000 | 5.920 | 0x60000020 |
| .rdata | 0x3000 | 0xa53 | 0x1000 | 3.798 | 0x40000040 |
| .data | 0x4000 | 0x388 | 0x1000 | 0.969 | 0xc0000040 |
| .rsrc | 0x5000 | 0x838 | 0x1000 | 1.889 | 0x40000040 |
| .reloc | 0x6000 | 0x3ec | 0x1000 | 2.053 | 0x42000040 |

## Rich header (product id, build, count)

- 14 / 7299 x1
- 10 / 8447 x4
- 11 / 8168 x1
- 4 / 8168 x8
- 0 / 0 x3
- 1 / 0 x52
- 19 / 8034 x3
- 11 / 8447 x1
- 6 / 1735 x1
- 4 / 8447 x3

## Imports

- **USER32.dll** (10): SetCursor, DialogBoxParamA, MessageBoxA, GetActiveWindow, EndDialog, IsDlgButtonChecked, GetParent, CheckRadioButton, LoadStringA, LoadCursorA
- **COMCTL32.dll** (1): #17
- **mesh.dll** (7): ?setNumVerts@Mesh@@QAEHHHH@Z, ?setNumFaces@Mesh@@QAEHHHH@Z, ?setNumTVFaces@Mesh@@QAEHHHH@Z, ?setNumTVerts@Mesh@@QAEHHH@Z, ?setEdgeVisFlags@Face@@QAEXHHH@Z, ?AutoSmooth@Mesh@@QAEXMHH@Z, ?buildNormals@Mesh@@QAEXXZ
- **geom.dll** (1): ?IdentityMatrix@Matrix3@@QAEXXZ
- **maxutil.dll** (6): ??0CStr@@QAE@ABV0@@Z, ??0CStr@@QAE@PBD@Z, ??BCStr@@QAEPADXZ, ??1CStr@@QAE@XZ, ?SplitPathFile@@YAXAAVCStr@@PAV1@1@Z, ??0CStr@@QAE@XZ
- **core.dll** (10): ?CreateNewTriObject@@YAPAVTriObject@@XZ, ?NewDefaultStdMat@@YAPAVStdMat2@@XZ, ?NewDefaultMultiMtl@@YAPAVMultiMtl@@XZ, ?AddAppDataChunk@Animatable@@QAEXVClass_ID@@KKKPAX@Z, ?triObjectClassID@@3VClass_ID@@A, ?NewDefaultBitmapTex@@YAPAVBitmapTex@@XZ, ?GetMasterScale@@YANH@Z, ?CenterWindow@@YAHPAUHWND__@@0@Z, ?SetName@MtlBase@@QAEXVCStr@@@Z, ?InitCustomControls@@YAXPAUHINSTANCE__@@@Z
- **MSVCRT.dll** (18): free, ftell, fseek, strchr, _purecall, fopen, __CxxFrameHandler, malloc, sscanf, fgets, strncmp, _adjust_fdiv, _initterm, _onexit, __dllonexit, fread, fclose, ??2@YAPAXI@Z

## Exports (Reoimp.dli)

- #1 0x11b0 LibDescription
- #2 0x11c0 LibNumberClasses
- #3 0x11d0 LibClassDesc
- #4 0x11e0 LibVersion

## Resources

DIALOG x1, STRING x3, VERSION x1
