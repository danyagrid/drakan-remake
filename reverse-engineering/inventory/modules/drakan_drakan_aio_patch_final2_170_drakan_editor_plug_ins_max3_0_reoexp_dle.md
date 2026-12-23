# Drakan/Drakan_AiO_Patch_Final2.170/Drakan/Editor/plug-ins/Max3.0/Reoexp.dle

| Field | Value |
|---|---|
| category | official editing tools, community-patched (AiO 2.170) |
| format | PE |
| size | 28672 |
| sha256 | 5abde2b3da1c835d723814f801e96083810cabaf169ead8dc8d71b7a63d9da9c |
| machine | x86 (i386) |
| dll | True |
| timestamp | 2000-04-12 20:29:43 UTC |
| linker | 6.00 |
| subsystem | Windows GUI |
| image_base | 0x10000000 |
| entry_rva | 0x28c1 |
| entry_section | .text |
| packing | none |
| debug | None |

## Version information

- FileVersion(fixed): 3.0.0.0
- ProductVersion(fixed): 3.0.0.0
- CompanyName: Surreal Software
- FileDescription: reoout
- FileVersion: 3.0
- InternalName: reoout
- LegalCopyright: Copyright © 1996
- OriginalFilename: reoout.dle
- ProductName: Surreat Software reoout
- ProductVersion: 3.0

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x19a5 | 0x2000 | 5.550 | 0x60000020 |
| .rdata | 0x3000 | 0xae3 | 0x1000 | 4.016 | 0x40000040 |
| .data | 0x4000 | 0x4dc | 0x1000 | 1.388 | 0xc0000040 |
| .rsrc | 0x5000 | 0x580 | 0x1000 | 1.280 | 0x40000040 |
| .reloc | 0x6000 | 0x3c2 | 0x1000 | 2.009 | 0x42000040 |

## Rich header (product id, build, count)

- 14 / 7299 x1
- 10 / 8447 x4
- 11 / 8168 x1
- 4 / 8168 x8
- 0 / 0 x3
- 1 / 0 x56
- 19 / 8034 x7
- 11 / 8447 x2
- 6 / 1735 x1
- 4 / 8447 x3

## Imports

- **KERNEL32.dll** (1): GetModuleFileNameA
- **USER32.dll** (12): GetActiveWindow, MessageBoxA, SetWindowLongA, GetWindowLongA, IsDlgButtonChecked, EndDialog, GetParent, CheckDlgButton, DialogBoxParamA, LoadCursorA, LoadStringA, SetCursor
- **COMCTL32.dll** (1): #17
- **VERSION.dll** (3): VerQueryValueA, GetFileVersionInfoA, GetFileVersionInfoSizeA
- **mesh.dll** (2): ?buildRenderNormals@Mesh@@QAEXXZ, ?getFaceMtlIndex@Mesh@@QAEGH@Z
- **geom.dll** (7): ??0Point3@@QAE@XZ, ?Length@Point3@@QBEMXZ, ??TPoint3@@QBE?AV0@ABV0@@Z, ?Normalize@@YA?AVPoint3@@ABV1@@Z, ??D@YA?AVPoint3@@ABVMatrix3@@ABV0@@Z, ?NoTrans@Matrix3@@QAEXXZ, ??GPoint3@@QBE?AV0@ABV0@@Z
- **maxutil.dll** (6): ??0CStr@@QAE@PBD@Z, ??0CStr@@QAE@XZ, ??4CStr@@QAEAAV0@PBD@Z, ?data@CStr@@QAEPADXZ, ??1CStr@@QAE@XZ, ??BCStr@@QAEPADXZ
- **core.dll** (8): ?InitCustomControls@@YAXPAUHINSTANCE__@@@Z, ?GetAppDataChunk@Animatable@@QAEPAVAppDataChunk@@VClass_ID@@KK@Z, ?triObjectClassID@@3VClass_ID@@A, ?GetMasterScale@@YANH@Z, ?CenterWindow@@YAHPAUHWND__@@0@Z, ?SetSaveRequiredFlag@@YAXH@Z, ?AddAppDataChunk@Animatable@@QAEXVClass_ID@@KKKPAX@Z, ?RemoveAppDataChunk@Animatable@@QAEHVClass_ID@@KK@Z
- **MSVCRT.dll** (17): sprintf, _purecall, free, _mbscmp, __dllonexit, _onexit, fopen, _EH_prolog, _strdate, fprintf, fwrite, fclose, __CxxFrameHandler, ??2@YAPAXI@Z, malloc, _adjust_fdiv, _initterm

## Exports (Reoexp.dle)

- #1 0x105b LibDescription
- #2 0x1064 LibNumberClasses
- #3 0x1068 LibClassDesc
- #4 0x1077 LibVersion

## Resources

DIALOG x1, STRING x2, VERSION x1
