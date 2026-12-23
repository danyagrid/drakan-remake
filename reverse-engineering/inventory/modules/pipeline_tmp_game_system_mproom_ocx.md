# pipeline/tmp/game/system/mproom.ocx

| Field | Value |
|---|---|
| category | retail disc, third-party bundled (online service client / installer) |
| format | PE |
| size | 54784 |
| sha256 | e2b141d644c4c538a1607157fc4cb4d59cca2564bbc9e526af2eab65119cf530 |
| machine | x86 (i386) |
| dll | True |
| timestamp | 1999-01-16 03:28:55 UTC |
| linker | 4.20 |
| subsystem | Windows GUI |
| image_base | 0x10000000 |
| entry_rva | 0x49b0 |
| entry_section | .text |
| packing | none |
| debug | None |

## Version information

- FileVersion(fixed): 1.0.0.1
- ProductVersion(fixed): 1.0.0.1
- CompanyName: \FileDescription
- FileDescription: MpRoom OLE Control Module
- FileVersion: 1, 0, 0, 1
- InternalName: MPROOM
- LegalCopyright: Copyright © 1997
- OriginalFilename: MPROOM.OCX
- ProductName: MpRoom OLE Control Module
- ProductVersion: 1, 0, 0, 1

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x3bc4 | 0x3c00 | 6.036 | 0x60000020 |
| .rdata | 0x5000 | 0x18d3 | 0x1a00 | 3.800 | 0x40000040 |
| .data | 0x7000 | 0x18d0 | 0x600 | 4.012 | 0xc0000040 |
| .idata | 0x9000 | 0xde8 | 0xe00 | 5.271 | 0xc0000040 |
| .rsrc | 0xa000 | 0x58a4 | 0x5a00 | 3.739 | 0x40000040 |
| .reloc | 0x10000 | 0xd0e | 0xe00 | 6.058 | 0x42000040 |

## Imports

- **MFC42.DLL** (269): #3262, #3831, #3825, #3079, #4080, #4622, #4424, #3681, #743, #446, #825, #1212, #1168, #1226, #4570, #4672, #4843, #5011, #5265, #4376, #4853, #4998, #4713, #2514, #6052, #4078, #1775, #4407, #5241, #2385, #5163, #6371, #4353, #5286, #3798, #4837, #4438, #2648, #2055, #6376, #3749, #5065, #1727, #5261, #2446, #2124, #5277, #3279, #4625, #4425, #746, #449, #2278, #6055, #1776, #6374, #5290, #3353, #3830, #4627, #3742, #818, #686, #384, #567, #4275, #2379, #2864, #2097, #6215, #755, #470, #2754, #5805, #1877, #4249, #2486, #2687, #599, #1177, #1243, #1210, #1573, #2439, #1693, #5618, #994, #4342, #4687, #4639, #5674, #2156, #4856, #4920, #6002, #2137, #1963, #5213, #2953, #3868, #5150, #4705, #4707, #2876, #2998, #5649, #4113, #4661, #4660, #4768, #4650, #4903, #4548, #4521, #4594, #4988, #4441, #2985, #4935, #4659, #3081, #2976, #4668, #4667, #4666, #4648, #4689, #5023, #4654, #4643, #4354, #4780, #4649, #4637, #4636, #5060, #4584, #4371, #4361, #4356, #4739, #4741, #4738, #4409, #4603, #823, #4415, #4992, #4979, #2488, #3404, #4539, #2954, #2384, #6370, #2983, #3148, #3260, #4466, #3269, #2986, #3080, #4081, #4624, #5825, #723, #800, #3946, #540, #423, #2541, #4949, #641, #324, #5033, #4299, #3996, #2862, #6199, #2100, #4459, #2795, #3286, #4224, #858, #537, #2860, #2096, #2453, #4502, #4220, #2584, #3654, #2582, #4402, #3370, #3640, #3663, #693, #4243, #1644, #6007, #3998, #6270, #613, #5791, #289, #2438, #2724, #3952, #6375, #4486, #2554, #2512, #5731, #3922, #1089, #5199, #2396, #3346, #5300, #5302, #4079, #4698, #5307, #5289, #5714, #3401, #3670, #815, #561, #6354, #1216, #1227, #3147, #2982, #5498, #4472, #6365, #3326, #6364, #4252, #1892, #3278, #3136, #4465, #3259, #4909, #4908, #4925, #4930, #5008, #1575, #600, #1182, #826, #1578, #269, #1570, #1197, #1131, #1132, #1116, #6412, #1255, #342, #1176, #1577, #1253
- **MSVCRT.dll** (17): free, _onexit, strrchr, __dllonexit, ??1type_info@@UAE@XZ, _initterm, _adjust_fdiv, memset, strncpy, realloc, strlen, strcpy, malloc, sprintf, _EH_prolog, __CxxFrameHandler, _stricmp
- **KERNEL32.dll** (8): GetModuleFileNameA, LocalAlloc, Sleep, GetVersion, GlobalFree, GlobalAlloc, GetTickCount, LocalFree
- **USER32.dll** (16): ClientToScreen, SetWindowLongA, CreatePopupMenu, AppendMenuA, GetWindowLongA, GetMessagePos, SetRect, IsWindow, GetClientRect, InvalidateRect, GetCapture, ReleaseCapture, PostMessageA, SendMessageA, SetCapture, EnableWindow
- **GDI32.dll** (4): GetObjectA, RealizePalette, DeleteObject, GetDeviceCaps
- **COMCTL32.dll** (3): ImageList_GetImageCount, ImageList_Draw, ImageList_AddMasked
- **OLEAUT32.dll** (2): #2, #162

## Exports (MPROOM.OCX)

- #1 0x4b5e DllCanUnloadNow
- #2 0x4afa DllGetClassObject
- #3 0x3d60 DllRegisterServer
- #4 0x3df0 DllUnregisterServer

## Resources

named x1, BITMAP x10, ICON x2, DIALOG x2, STRING x2, GROUP_ICON x1, VERSION x1

## MSVC RTTI type names (4)

```
.?AVAFX_MODULE_STATE@@
.?AVCNoTrackObject@@
.?AV_AFX_DLL_MODULE_STATE@@
.?AVtype_info@@
```
