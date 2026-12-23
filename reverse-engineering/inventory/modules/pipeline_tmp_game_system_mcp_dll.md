# pipeline/tmp/game/system/mcp.dll

| Field | Value |
|---|---|
| category | retail disc, third-party bundled (online service client / installer) |
| format | PE |
| size | 67072 |
| sha256 | 1b86b39ee2a49e9f326c6037f80a00688a01a13eaddc710b4360c641c5ba39d1 |
| machine | x86 (i386) |
| dll | True |
| timestamp | 1999-01-09 08:27:01 UTC |
| linker | 4.20 |
| subsystem | Windows GUI |
| image_base | 0x10000000 |
| entry_rva | 0xca80 |
| entry_section | .text |
| packing | none |
| debug | None |

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0xbbc8 | 0xbc00 | 6.114 | 0x60000020 |
| .rdata | 0xd000 | 0xa79 | 0xc00 | 5.119 | 0x40000040 |
| .data | 0xe000 | 0x2500 | 0x2400 | 6.949 | 0xc0000040 |
| .idata | 0x11000 | 0x69c | 0x800 | 4.261 | 0xc0000040 |
| .rsrc | 0x12000 | 0x544 | 0x600 | 2.894 | 0x40000040 |
| .reloc | 0x13000 | 0x700 | 0x800 | 5.854 | 0x42000040 |

## Imports

- **MPLAYER.dll** (53): #236, #258, #256, #428, #430, #234, #208, #254, #255, #222, #429, #271, #383, #354, #356, #340, #334, #341, #239, #113, #200, #224, #257, #235, #442, #335, #45, #46, #44, #26, #109, #78, #110, #122, #384, #114, #115, #112, #427, #431, #438, #121, #108, #29, #353, #277, #352, #370, #360, #275, #289, #127, #274
- **WSOCK32.dll** (11): #111, #16, #19, #12, #4, #3, #23, #8, #14, #15, #9
- **ADVAPI32.dll** (7): RegOpenKeyExA, RegDeleteValueA, RegEnumValueA, RegQueryValueExA, RegCreateKeyExA, RegSetValueExA, RegCloseKey
- **USER32.dll** (1): LoadStringA
- **MSVCRT.dll** (15): memcmp, strrchr, strcpy, strlen, sprintf, memcpy, malloc, _adjust_fdiv, strcat, _initterm, strncpy, calloc, free, time, memset
- **KERNEL32.dll** (17): DeleteCriticalSection, LeaveCriticalSection, ResetEvent, EnterCriticalSection, WaitForSingleObject, InitializeCriticalSection, CreateEventA, GetTickCount, CreateThread, Sleep, GlobalAlloc, GetVersion, GlobalFree, CloseHandle, DisableThreadLibraryCalls, GetModuleHandleA, SetEvent

## Exports (mcp.dll)

- #1 0x6f31 ?MCPGenericNVTreeRequest@@YGHPAIP6AXIPAX@Z1KPAPAU__unnamed@@3@Z
- #2 0x6e2a ?MCPGetUserInfo@@YGHPADPAIP6AXIPAX@Z2PAK@Z
- #3 0x517c ?MCPGetUserWebToken@@YGHPAIP6AXIPAX@Z1PADH@Z
- #4 0x1ca9 ?MCPOpenSessionRaw@@YGHHPAH@Z
- #5 0x704c ?MCPSetActiveMode@@YGHKHHPAIP6AXIPAX@Z1@Z
- #6 0x67ce _MCPAddBuddy@16
- #7 0x4c90 _MCPCancelHold@16
- #8 0x62d1 _MCPCreateBuddyList@20
- #9 0x254d _MCPCreateLogOn@12
- #10 0x47af _MCPCreatePlayer@24
- #11 0x4d82 _MCPCreateSubAccount@28
- #12 0x68b7 _MCPDeleteBuddy@16
- #13 0x6511 _MCPDeleteBuddyList@16
- #14 0x4eca _MCPDeleteSubAccount@16
- #15 0x69a0 _MCPEditBuddy@16
- #16 0x65fb _MCPEditBuddyList@16
- #17 0x5c0f _MCPEnableIncomingAdminMessages@4
- #18 0x7040 _MCPEnableIncomingNVTreeRequests@4
- #19 0x5b0b _MCPEnableIncomingSendMessages@4
- #20 0x2599 _MCPFindMatchMaker@16
- #21 0x4fc6 _MCPGetAccountUserList@20
- #22 0x51ea _MCPGetBillingPlan@16
- #23 0x606c _MCPGetBillingPlans@16
- #24 0x5364 _MCPGetBillingRate@24
- #25 0x5459 _MCPGetBillingStatement@32
- #26 0x5e36 _MCPGetBillingTypes@12
- #27 0x63b1 _MCPGetBuddyList@20
- #28 0x6c86 _MCPGetCensusData@28
- #29 0x1c20 _MCPGetCurrentTLADDR@4
- #30 0x4b21 _MCPGetGizmoPlayerID@8
- #31 0x568e _MCPGetLogOnUserInfo@8
- #32 0x561f _MCPGetLogOnUserList@12
- #33 0x2559 _MCPGetLogOnUserName@8
- #34 0x5114 _MCPGetMasterFlag@16
- #35 0x6a89 _MCPGetPlayerAttrib@32
- #36 0x4942 _MCPGetPlayerList@24
- #37 0x5e11 _MCPGetServorae@16
- #38 0x5d24 _MCPGetServoraeNB@28
- #39 0x1a7c _MCPGetSession@0
- #40 0x2a75 _MCPGetUserAttrib@32
- #41 0x3ba2 _MCPGetUserBilling@16
- #42 0x60e1 _MCPGetUserBillingPlans@28
- #43 0x4171 _MCPGetUserContact@16
- #44 0x41d9 _MCPGetUserOverview@20
- #45 0x4b9e _MCPHoldUserName@16
- #46 0x1c82 _MCPIsLoggedOn@0
- #47 0x649c _MCPListBuddiesOnLine@16
- #48 0x61e6 _MCPListBuddyLists@20
- #49 0x6ba0 _MCPListPlayers@24
- #50 0x2528 _MCPLogOff@0
- #51 0x1fe9 _MCPLogOn@20
- #52 0x2006 _MCPLogOnEx@24
- #53 0x587b _MCPMessageAccept@16
- #54 0x1c88 _MCPOpenSession@0
- #55 0x1fcb _MCPReLogon@8
- #56 0x19cd _MCPSarkResponse@20
- #57 0x5c1b _MCPSendAdminMessage@16
- #58 0x56b8 _MCPSendMessage@40
- #59 0x5252 _MCPSetBillingPlan@28
- #60 0x66e4 _MCPSetBuddyCloak@16
- #61 0x19bf _MCPSetCallBack@8
- #62 0x1995 _MCPSetHostVersion@4
- #63 0x19d2 _MCPSetMCPTlAddr@4
- #64 0x468a _MCPSetPassword@28
- #65 0x3515 _MCPSetUserAttrib@32
- #66 0x4692 _MCPSetUserAttribPerm@28
- #67 0x43c3 _MCPSetUserBilling@24
- #68 0x42d2 _MCPSetUserContact@16
- #69 0x5f67 _MCPSetUserISPInfo@16
- #70 0x4568 _MCPSetUserOverview@20
- #71 0x56a1 _MCPUpdateUserRegInfo@12
- #72 0x18c3 mp_access_encrypted_reg_info
- #73 0x1532 mp_delete_user_data
- #74 0x12b4 mp_get_user_logon_info
- #75 0x11d9 mp_lookup_mcp
- #76 0x14a3 mp_lookup_user_data
- #77 0x12f2 mp_lookup_user_list
- #78 0x1157 mp_record_mcp
- #79 0x1402 mp_record_user_data
- #80 0x158d mp_update_user_reg_info

## Resources

STRING x2
