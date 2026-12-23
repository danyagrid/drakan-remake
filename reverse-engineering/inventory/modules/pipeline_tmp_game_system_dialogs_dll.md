# pipeline/tmp/game/system/dialogs.dll

| Field | Value |
|---|---|
| category | retail disc, third-party bundled (online service client / installer) |
| format | PE |
| size | 39424 |
| sha256 | ce983da9369ef7d88fd460ce6114b19e1af9717df7c7d124c5bdeb0a8e31c0d3 |
| machine | x86 (i386) |
| dll | True |
| timestamp | 1999-01-09 08:27:59 UTC |
| linker | 4.20 |
| subsystem | Windows GUI |
| image_base | 0x10000000 |
| entry_rva | 0x3eb0 |
| entry_section | .text |
| packing | none |
| debug | None |

## Version information

- FileVersion(fixed): 1.0.0.1
- ProductVersion(fixed): 1.0.0.1
- CompanyName: @FileDescription
- FileDescription: DIALOGS DLL
- FileVersion: 1, 0, 0, 1
- InternalName: DIALOGS
- LegalCopyright: Copyright © 1995
- OriginalFilename: DIALOGS.DLL
- ProductName: DIALOGS Dynamic Link Library
- ProductVersion: 1, 0, 0, 1

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x3000 | 0x3000 | 5.939 | 0x60000020 |
| .rdata | 0x4000 | 0x15af | 0x1600 | 4.041 | 0x40000040 |
| .data | 0x6000 | 0x16b8 | 0x600 | 4.549 | 0xc0000040 |
| .idata | 0x8000 | 0xbf2 | 0xc00 | 5.323 | 0xc0000040 |
| .rsrc | 0x9000 | 0x2eec | 0x3000 | 4.036 | 0x40000040 |
| .reloc | 0xc000 | 0xdde | 0xe00 | 4.969 | 0x42000040 |

## Imports

- **mcp.dll** (7): _MCPGetLogOnUserList@12, _MCPIsLoggedOn@0, _MCPGetUserAttrib@32, _MCPGetLogOnUserName@8, _MCPGetLogOnUserInfo@8, _MCPLogOff@0, _MCPLogOn@20
- **MPLAYER.dll** (3): #109, #78, #77
- **MFC42.DLL** (180): #6374, #4353, #5163, #3798, #4837, #2385, #5290, #2648, #2055, #4441, #3749, #5065, #1727, #5261, #6376, #2124, #5277, #2982, #3147, #3259, #2446, #3136, #3262, #2985, #3081, #2976, #3402, #3830, #3831, #3825, #4465, #4080, #4627, #4424, #3610, #656, #818, #800, #860, #540, #567, #825, #3079, #2379, #5265, #4376, #4853, #4998, #2514, #6052, #1775, #5280, #4425, #3663, #3619, #3626, #6215, #3092, #2086, #4160, #2243, #641, #2370, #4275, #858, #2414, #326, #823, #1816, #324, #4234, #535, #4710, #3089, #922, #924, #6199, #2452, #3874, #5161, #5162, #5160, #4905, #6334, #4976, #4948, #4358, #4377, #4407, #5241, #4835, #768, #491, #1907, #4258, #2864, #4274, #6375, #4486, #2554, #2512, #5731, #3922, #1089, #5199, #2396, #3346, #5300, #5302, #2725, #4079, #4698, #5307, #5289, #5714, #4622, #3738, #815, #561, #613, #3953, #289, #1134, #1776, #1200, #941, #1199, #1243, #2737, #2614, #1147, #1158, #4299, #537, #536, #1908, #4259, #2882, #2411, #2023, #4218, #2578, #4398, #3582, #2575, #4396, #3574, #616, #609, #2302, #2301, #2289, #2299, #5981, #3317, #2642, #4129, #2645, #4078, #6055, #4854, #5287, #4742, #599, #342, #1176, #1182, #1116, #6412, #1575, #600, #826, #1578, #269, #1570, #1197, #1253, #1577, #1168, #1255
- **MSVCRT.dll** (27): isdigit, ??1type_info@@UAE@XZ, iscntrl, malloc, _stricmp, _initterm, _adjust_fdiv, free, _onexit, __dllonexit, strcat, _chmod, isalpha, localtime, strncpy, mktime, strchr, strcpy, _mbscmp, strlen, __CxxFrameHandler, _EH_prolog, rand, _strnicmp, _utime, _stat, _access
- **KERNEL32.dll** (7): Sleep, GlobalAlloc, GlobalFree, GetVersion, GetSystemDirectoryA, LocalFree, LocalAlloc
- **USER32.dll** (12): wsprintfA, SetFocus, LoadCursorA, GetDesktopWindow, GetParent, IsRectEmpty, WinHelpA, ClientToScreen, SendMessageA, UpdateWindow, EnableWindow, SetCursor
- **GDI32.dll** (1): GetDeviceCaps
- **ADVAPI32.dll** (3): RegOpenKeyExA, RegQueryValueExA, RegCloseKey

## Exports (DIALOGS.dll)

- #1 0x1d6c LogOn
- #2 0x241e LogOff
- #3 0x252c CreateAccount
- #4 0x2531 CreateAccountPromo
- #5 0x253b CreateUser
- #6 0x2545 ModifyAccount
- #7 0x25ee CreateProfile
- #8 0x25f3 SelectPortrait
- #9 0x25f8 ShowUserProfile
- #10 0x2540 DisplayURL
- #11 0x2536 CreateAccountISP
- #12 0x1d82 LogOnWithName
- #13 0x1d97 GetLogOnResult
- #14 0x252c _CreateAccount@4
- #15 0x2536 _CreateAccountISP@12
- #16 0x2531 _CreateAccountPromo@8
- #17 0x25ee _CreateProfile@4
- #18 0x253b _CreateUser@4
- #19 0x2540 _DisplayURL@12
- #20 0x241e _LogOff@4
- #21 0x1d6c _LogOn@4
- #22 0x1d82 _LogOnWithName@8
- #23 0x2545 _ModifyAccount@8
- #24 0x25f3 _SelectPortrait@4
- #25 0x25f8 _ShowUserProfile@8

## Resources

ICON x1, DIALOG x3, STRING x12, GROUP_ICON x1, VERSION x1, 240 x1

## MSVC RTTI type names (4)

```
.?AVAFX_MODULE_STATE@@
.?AVCNoTrackObject@@
.?AV_AFX_DLL_MODULE_STATE@@
.?AVtype_info@@
```
