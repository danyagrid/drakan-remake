# pipeline/tmp/game/system/gizmo.ocx

| Field | Value |
|---|---|
| category | retail disc, third-party bundled (online service client / installer) |
| format | PE |
| size | 260608 |
| sha256 | 79b054b4407cca7cdf52bed2ad63790d6dad13d90069250baa9e30502857b5d2 |
| machine | x86 (i386) |
| dll | True |
| timestamp | 1999-01-26 23:53:26 UTC |
| linker | 4.20 |
| subsystem | Windows GUI |
| image_base | 0x10000000 |
| entry_rva | 0x20930 |
| entry_section | .text |
| packing | none |
| debug | None |

## Version information

- FileVersion(fixed): 1.0.0.1
- ProductVersion(fixed): 1.0.0.1
- CompanyName: TFileDescription
- FileDescription: GIZMO OLE Control DLL
- FileVersion: 1.0.001
- InternalName: GIZMO
- LegalCopyright: Copyright © 1995, Mpath Interactive
- OriginalFilename: GIZMO.DLL
- ProductName: GIZMO
- ProductVersion: 1.0.001

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x1fb64 | 0x1fc00 | 6.327 | 0x60000020 |
| .rdata | 0x21000 | 0x56b2 | 0x5800 | 4.028 | 0x40000040 |
| .data | 0x27000 | 0x25928 | 0xc000 | 5.062 | 0xc0000040 |
| .idata | 0x4d000 | 0x1b8e | 0x1c00 | 5.529 | 0xc0000040 |
| .rsrc | 0x4f000 | 0x83a4 | 0x8400 | 4.297 | 0x40000040 |
| .reloc | 0x58000 | 0x40d4 | 0x4200 | 6.423 | 0x42000040 |

## Imports

- **MPLAYER.dll** (93): #109, #44, #411, #28, #434, #435, #433, #436, #432, #331, #418, #410, #30, #31, #449, #446, #448, #340, #343, #334, #338, #119, #115, #113, #111, #356, #337, #339, #363, #114, #77, #352, #370, #372, #360, #353, #200, #121, #207, #336, #256, #412, #47, #86, #416, #413, #415, #65, #333, #332, #425, #66, #414, #421, #33, #34, #422, #68, #420, #330, #235, #78, #43, #69, #224, #112, #110, #26, #108, #46, #225, #230, #271, #275, #277, #222, #229, #236, #38, #89, #60, #447, #61, #81, #71, #62, #80, #21, #45, #67, #239, #226, #438
- **mcp.dll** (24): _MCPGetLogOnUserName@8, _MCPGetUserOverview@20, _MCPGetGizmoPlayerID@8, _MCPLogOff@0, _MCPEnableIncomingSendMessages@4, _MCPSetUserAttrib@32, _MCPReLogon@8, _MCPGetUserAttrib@32, _MCPSetMCPTlAddr@4, _MCPSendMessage@40, _MCPGetUserBillingPlans@28, _MCPMessageAccept@16, _MCPIsLoggedOn@0, _MCPFindMatchMaker@16, _MCPEnableIncomingAdminMessages@4, _MCPEnableIncomingNVTreeRequests@4, _MCPSetCallBack@8, _MCPListPlayers@24, _MCPGetPlayerAttrib@32, _MCPGetCurrentTLADDR@4, _MCPLogOn@20, ?MCPGenericNVTreeRequest@@YGHPAIP6AXIPAX@Z1KPAPAU__unnamed@@3@Z, _MCPGetCensusData@28, _MCPGetSession@0
- **DIALOGS.dll** (9): _LogOff@4, _DisplayURL@12, _SelectPortrait@4, _LogOnWithName@8, _CreateAccount@4, _CreateUser@4, _CreateAccountPromo@8, _LogOn@4, _ModifyAccount@8
- **WINMM.dll** (1): #2
- **MFC42.DLL** (309): #4297, #994, #4342, #3874, #5289, #2864, #4698, #4079, #5307, #5302, #5300, #2724, #2396, #5199, #3346, #3922, #5731, #1089, #2554, #4486, #2512, #6282, #6283, #6375, #2295, #1641, #4476, #535, #1601, #924, #4459, #2795, #4502, #4949, #2541, #6030, #423, #3946, #2860, #5825, #4624, #723, #3080, #2986, #4081, #4466, #3260, #3269, #2983, #6370, #3148, #2954, #4539, #2384, #1131, #1132, #1116, #6412, #1575, #1182, #342, #1176, #1577, #1253, #1197, #1570, #1255, #1578, #826, #269, #600, #1227, #1216, #6354, #561, #815, #3670, #3401, #3353, #3278, #3404, #2488, #4979, #4992, #4415, #5008, #4603, #4409, #3952, #5714, #5265, #4998, #2514, #6052, #1775, #4407, #5280, #4425, #3597, #1771, #6366, #2413, #2024, #4219, #2581, #4401, #3639, #2575, #6055, #4078, #1776, #4396, #5241, #2385, #5163, #6374, #4353, #5290, #3798, #4837, #4441, #2648, #2055, #6376, #3749, #5065, #1727, #5261, #2446, #2124, #5277, #2982, #3147, #3259, #4465, #3136, #3262, #2985, #3081, #2976, #3402, #3830, #3831, #3825, #3079, #4080, #4627, #4424, #3574, #641, #609, #818, #692, #800, #860, #540, #567, #324, #825, #795, #2298, #2370, #2302, #4234, #6215, #6199, #4299, #4710, #3092, #858, #537, #4224, #2379, #2086, #6334, #656, #2764, #4202, #3803, #3610, #3721, #2362, #2301, #539, #755, #470, #3873, #2687, #599, #4376, #2364, #4853, #823, #1892, #4252, #6364, #3326, #6365, #4472, #5498, #4741, #4738, #4622, #3681, #743, #446, #1212, #1168, #1226, #4570, #4672, #4843, #5011, #4713, #6371, #5286, #4438, #3279, #4625, #746, #449, #2278, #2411, #2023, #4218, #2578, #4398, #3582, #616, #922, #2754, #2859, #3619, #3626, #3663, #5788, #4133, #4707, #5875, #2243, #472, #283, #2414, #3693, #3573, #5802, #2642, #1877, #4249, #2486, #4768, #4660, #1177, #1243, #1210, #1573, #2439, #1693, #5618, #4548, #4521, #4687, #4639, #5674, #2156, #4856, #4920, #6002, #2137, #1963, #5213, #2953, #3868, #5150, #4705, #4909, #2876, #2998, #5649, #4113, #4661, #4356, #4739, #4650, #4903, #4648, #4689, #4594, #4988, #4925, #4930, #4935, #4659, #4643, #4908, #4668, #4667, #4666, #4649, #4780, #5023, #4654, #4354, #4371, #4361, #4637, #4636, #5060, #4584
- **MSVCRT.dll** (47): _spawnv, memcpy, _except_handler3, srand, free, rand, strrchr, _exit, malloc, __p__iob, fprintf, printf, _beginthread, _mbsicmp, calloc, strncpy, abs, __dllonexit, _onexit, _initterm, _adjust_fdiv, ??1type_info@@UAE@XZ, _access, _stricmp, putchar, fread, sscanf, atoi, memset, fopen, ctime, fwrite, fclose, strcpy, strlen, time, localtime, strftime, strcat, sprintf, _EH_prolog, __CxxFrameHandler, memcmp, _endthread, strtok, strtoul, _strnicmp
- **KERNEL32.dll** (19): GetProcAddress, GetExitCodeThread, SetThreadPriority, Sleep, SetCurrentDirectoryA, CreateThread, CloseHandle, LoadLibraryA, WaitForSingleObject, FreeLibrary, GetTickCount, GetCurrentThread, LocalFree, LocalAlloc, GetVersion, GlobalFree, GlobalAlloc, GetModuleFileNameA, WaitForMultipleObjects
- **USER32.dll** (24): GetDC, FillRect, PtInRect, ReleaseDC, ClientToScreen, SetTimer, KillTimer, DispatchMessageA, TranslateMessage, GetClientRect, GetParent, UpdateWindow, GetSysColor, GetWindowLongA, InvalidateRect, PostMessageA, IsWindow, GetWindowRect, SendMessageA, EnableWindow, ScreenToClient, PeekMessageA, MessageBoxA, WinHelpA
- **GDI32.dll** (3): Ellipse, CreateSolidBrush, GetStockObject
- **ADVAPI32.dll** (7): RegEnumKeyExA, RegQueryValueExA, RegOpenKeyExA, RegDeleteKeyA, RegCreateKeyExA, RegCloseKey, RegSetValueExA
- **SHELL32.dll** (1): ShellExecuteA
- **OLEAUT32.dll** (2): #162, #2
- **WSOCK32.dll** (4): #52, #51, #10, #11

## Exports (GIZMO.OCX)

- #1 0x20afe DllCanUnloadNow
- #2 0x20a9a DllGetClassObject
- #3 0x1f8a8 DllRegisterServer
- #4 0x1f938 DllUnregisterServer

## Resources

named x1, BITMAP x1, DIALOG x12, STRING x2, VERSION x1, 240 x3

## MSVC RTTI type names (4)

```
.?AVAFX_MODULE_STATE@@
.?AVCNoTrackObject@@
.?AV_AFX_DLL_MODULE_STATE@@
.?AVtype_info@@
```
