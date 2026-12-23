# pipeline/tmp/game/system/mplayer.dll

| Field | Value |
|---|---|
| category | retail disc, third-party bundled (online service client / installer) |
| format | PE |
| size | 475648 |
| sha256 | 21b53ecbc6b54d2432b7d1f972a3c89af1662300549ea9e35d00219a9b291156 |
| machine | x86 (i386) |
| dll | True |
| timestamp | 1999-01-19 00:40:38 UTC |
| linker | 4.20 |
| subsystem | Windows GUI |
| image_base | 0x10000000 |
| entry_rva | 0x11a50 |
| entry_section | .text |
| packing | none |
| debug | None |

## Version information

- FileVersion(fixed): 1.0.9.2
- ProductVersion(fixed): 1.0.9.2
- CompanyName: ^FileDescription
- FileDescription: MPATH Multiplayer Game DLL
- FileVersion: 1, 0, 9, 2
- InternalName: MPLAYER
- LegalCopyright: Copyright © 1995
- OriginalFilename: MPLAYER.DLL
- ProductName: Mpath Mplayer DLL
- ProductVersion: 1, 0, 9, 2

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x513ec | 0x51400 | 5.985 | 0x60000020 |
| .rdata | 0x53000 | 0x1f9e | 0x2000 | 5.412 | 0x40000040 |
| .data | 0x55000 | 0x273d8 | 0x19600 | 5.484 | 0xc0000040 |
| .idata | 0x7d000 | 0xb28 | 0xc00 | 5.058 | 0xc0000040 |
| .rsrc | 0x7e000 | 0x1e28 | 0x2000 | 3.256 | 0x40000040 |
| .reloc | 0x80000 | 0x4698 | 0x4800 | 6.630 | 0x42000040 |

## Imports

- **TSD32.dll** (6): #10, #11, #13, #14, #12, #15
- **WSOCK32.dll** (28): #14, #12, #55, #6, #8, #151, #20, #7, #17, #21, #15, #2, #115, #116, #23, #4, #19, #18, #16, #111, #3, #10, #52, #1, #13, #11, #9, #57
- **MFC42.DLL** (1): #1168
- **MSVCRT.dll** (50): _isctype, _adjust_fdiv, exit, vsprintf, _vsnprintf, fopen, _strdup, realloc, __p__pctype, __p___mb_cur_max, strchr, strncat, calloc, strncpy, strtol, sprintf, _ftol, free, malloc, _initterm, rename, _stat, fclose, strcmp, _strnicmp, fwrite, printf, memset, localtime, strtoul, strcat, _timezone, _unlink, _stricmp, memcmp, _errno, rand, tolower, sscanf, atoi, qsort, strcpy, memcpy, strlen, __p__iob, time, fprintf, getc, fgets, __p__timezone
- **KERNEL32.dll** (41): ReleaseMutex, GetSystemInfo, CreateMutexA, MapViewOfFile, HeapFree, HeapAlloc, HeapDestroy, HeapCreate, TlsGetValue, TlsSetValue, TlsFree, TlsAlloc, GetSystemTime, ExitThread, SetThreadPriority, GetVersion, GlobalAlloc, GlobalFree, ResetEvent, CloseHandle, GetEnvironmentVariableA, GetTickCount, GetCurrentProcessId, GetModuleFileNameA, CreateThread, GetLastError, CreateEventA, InitializeCriticalSection, WaitForSingleObject, FreeLibrary, GetCurrentThread, DeleteCriticalSection, EnterCriticalSection, GetCurrentThreadId, CreateFileMappingA, GetThreadPriority, SetEvent, LeaveCriticalSection, LoadLibraryA, GetProcAddress, GetLocalTime
- **USER32.dll** (8): MessageBeep, GetFocus, MessageBoxA, LoadStringA, wsprintfA, DialogBoxParamA, EndDialog, PostMessageA
- **ADVAPI32.dll** (5): RegCreateKeyExA, RegSetValueExA, RegOpenKeyExA, RegQueryValueExA, RegCloseKey

## Exports (MPLAYER.dll)

- #2 0x66d0 DLLFunction2
- #3 0x66e0 DLLFunction3
- #4 0x66f0 DLLFunction4
- #5 0x6700 DLLDialogBox
- #6 0x6730 DLLDlgProc
- #7 0xf4f0 TEST1Connect
- #8 0xf6c0 TEST1Listen
- #9 0xf7c0 TEST1Name
- #10 0xf840 TEST1Send
- #11 0xf8b0 TEST1Receive
- #12 0x89e0 TEST2MPRQInit
- #13 0x8ab0 TEST2MPRQChanCreate
- #14 0x8cd0 TEST2MPRQSendReq
- #15 0x8d20 TEST2MPRQChanDestroy
- #16 0x8a80 TEST2MPRQTerm
- #17 0x8aa0 TEST2MPRQStep
- #18 0x8d30 TEST2MPRQThread
- #19 0x77f0 GetFirstMessageLength
- #20 0x7a10 MakeIPAddress
- #21 0x7a70 MakeMPAddress
- #22 0x7ab0 FakeJoinGame
- #23 0xb180 FakeFindGame
- #24 0xef50 BuildSockAddr
- #25 0x66a0 DLLFunction1
- #26 0x6760 strmcpy
- #27 0x83b0 DoFreeICMP
- #28 0x8360 DoPingICMP
- #29 0x27a68 MPIsSessReliable
- #30 0x65c0 MPlayerInit
- #31 0x6690 MPlayerDestroy
- #32 0x10190 MPlayerVersion
- #33 0x101b0 MPSetTrace
- #34 0xfcf0 MPTraceMsg
- #35 0x83d0 MPPingSession
- #36 0x8920 MPPingGame
- #37 0x88d0 MPPingGULP
- #38 0x87f0 MPPingMPTlAddr
- #39 0x8960 MPTraceRoute
- #40 0xf000 MPNetInit
- #41 0xf210 MPNetCleanup
- #42 0x6180 MPGetMyHostName
- #43 0x6140 MPGetMyIPText
- #44 0x16a8d MPStringToTlAddr
- #45 0x16f9d MPTlToSockAddr
- #46 0x16396 MPTLADDRtostr
- #47 0x17448 MPGetTlIPAddr
- #60 0xbb70 MPJoinGame
- #61 0xbb90 MPLeaveGame
- #62 0xbdb0 MPEnumGULPs
- #63 0xc590 MPCreateGULP
- #64 0xcc80 MPFindGULP
- #65 0xceb0 MPEnumPlayers
- #66 0xd300 MPQueryPlayer
- #67 0xaee0 GetGamePtr
- #68 0xb000 MPGetMPAddr
- #69 0xb020 MPSaveGameDef
- #70 0xb080 MPLoadGameDef
- #71 0xc4b0 MPQueryGULP
- #72 0xd720 MPGetNameByAddr
- #73 0xc890 MPCreateGULP_MC
- #74 0xc900 MPCreateGULP_SI
- #75 0xc990 MPCreateGULP_CS
- #76 0xb1d0 PrepareGameDef
- #77 0xad30 MPLoadBinaryObject
- #78 0xad50 MPSaveBinaryObject
- #79 0x1ca0 MPSaveResults
- #80 0x6ce0 MPOpenGULP
- #81 0xee90 MPCloseGULP
- #82 0x76f0 MPWriteGULP
- #83 0x7860 MPReadGULP
- #84 0x7380 CleanupGULPs
- #85 0x6aa0 InitGULPs
- #86 0x7290 IsGULPConnected
- #87 0x7790 CountGULPQ
- #88 0x7710 IsGULPQEmpty
- #89 0x69a0 MPGetGULPMeter
- #90 0x9300 MPSpeechInit
- #91 0x9320 MPSpeechDestroy
- #92 0x9970 MPOpenPhraseRQ
- #93 0x9e90 MPClosePhraseRQ
- #94 0x9d90 MPSendPhraseDataRQ
- #95 0x9380 MPSpeechInX
- #96 0x9820 MPSpeechIn
- #97 0x8f30 MPIsReadyToPlay
- #98 0x8f70 MPGetCodecInfo
- #99 0x8fe0 MPGetQueueInfo
- #100 0x9940 MPOpenPhrase
- #101 0x9d50 MPSendPhraseData
- #102 0x9e60 MPClosePhrase
- #103 0x9150 MPQueueSpeech
- #104 0x92e0 MPSpeechHandler
- #105 0x8d60 MPGetSpeechStats
- #106 0x104b0 MPAbort
- #107 0x10790 MPProgramException
- #108 0x10200 MPError
- #109 0x10360 MPInfo
- #110 0x102b0 MPWarn
- #111 0x20f47 MPSessOpen
- #112 0x21380 MPSessClose
- #113 0x21e33 MPCReq
- #114 0x22677 MPSReqComplete
- #115 0x22ac3 MPSReqNoRespComplete
- #119 0x10400 MPDebug
- #120 0x69e0 MPResetGULPMeter
- #121 0x2234b MPCReqSync
- #122 0x106a0 mp_log
- #123 0x10670 mp_error
- #124 0xec30 MPOpenSpeechGULP
- #125 0xedf0 MPCloseSpeechGULP
- #126 0x35d49 MPSessDataKeyGet
- #127 0x35a88 MPSessDataKeySet
- #128 0x35118 MPSessCntlKeyGet
- #129 0x3538f MPSessCntlKeySet
- #130 0x1120 MPSpeechCompressionInit
- #131 0x1130 MPSpeechCompressionCleanup
- #132 0x1140 MPResetCompression
- #133 0x1180 MPCompressSpeech
- #134 0x11d0 MPDecompressSpeech
- #135 0x10b0 MPGetCodecParameters
- #136 0x1b30 SelectDecompressionStyle
- #137 0x1af0 SelectCompressionStyle
- #200 0x11f50 xdrmem_create
- #206 0x15303 xdr_sizeof
- #207 0x152e0 xdr_free
- #208 0x11b20 xdrdmem_create
- #220 0x15372 xdr_void
- #221 0x15387 xdr_int
- #222 0x153c1 xdr_u_int
- #223 0x153fb xdr_long
- #224 0x1546c xdr_u_long
- #225 0x1578c xdr_short
- #226 0x15837 xdr_u_short
- #227 0x15975 xdr_bool
- #228 0x15a4e xdr_enum
- #229 0x158e4 xdr_char
- #230 0x1592c xdr_u_char
- #234 0x1d2d0 xdr_array
- #235 0x15bc0 xdr_bytes
- #236 0x15a99 xdr_opaque
- #237 0x476ca xdr_pointer
- #238 0x475e0 xdr_reference
- #239 0x15df6 xdr_string
- #240 0x15d5a xdr_union
- #241 0x1d469 xdr_vector
- #242 0x15fd4 xdr_wrapstring
- #250 0x4f350 xdr_MCP_L_PLAYERS_INSTANCE_ELEMENT
- #251 0x4f3cf xdr_MCP_L_PLAYERS_INSTANCE_RESP
- #252 0x4f416 xdr_MCP_INFO_NAME
- #253 0x4f4bb xdr_MCP_INFO_ADDRESS
- #254 0x4f584 xdr_MCP_USER_CONTACT
- #255 0x4f66d xdr_MCP_USER_BILLING
- #256 0x4f732 xdr_MCP_USER_OVERVIEW
- #257 0x4fdde xdr_MCP_USER_USAGE
- #258 0x50955 xdr_MCP_L_BILLING_PLANS_RESP
- #270 0x18af0 xdr_MPADDR
- #271 0x18b27 xdr_MPTLADDR
- #272 0x18b82 xdr_mptladdr
- #273 0x18bb9 xdr_MPTLADDR_ARRAY
- #274 0x18e06 debug_malloc
- #275 0x19702 debug_calloc
- #276 0x197a7 debug_realloc
- #277 0x1a020 debug_free
- #280 0x3c100 xdr_IDEAPlainKey
- #281 0x3c140 xdr_IDEACipherKey
- #282 0x3c179 xdr_IDEAkey
- #283 0x3c1b0 xdr_PKkey
- #284 0x3c1e7 xdr_PADkey
- #285 0x3c227 xdr_PADCipherKey
- #286 0x4ba50 xdr_fstring
- #289 0x3c260 xdr_BLOWFISHkey
- #300 0xdb60 MPEnableJoinLeaveNotification
- #301 0xe0f0 MPDisableJoinLeaveNotification
- #302 0x6860 MPWriteGULPExtended
- #310 0xff40 MPEnableAutoErrorMessageBoxes
- #311 0x10040 MPLogReturnVal
- #312 0x10150 MPGetLastError
- #313 0x10160 MPGetErrorText
- #314 0xff50 MPDisplayError
- #320 0x7b30 MPMessageHandler
- #322 0x7750 MPIsDataReady
- #323 0xffb0 MPLogAPICall
- #324 0x8fd0 MPSetCodecFlags
- #325 0x8fa0 MPGetCodecFlags
- #326 0x6790 MPIPX_DoPeriodicUpdate
- #327 0x67a0 MPIPX_GetMachineInfo
- #328 0x67b0 MPIPX_GetNumberRemoteMachine
- #329 0x67c0 MPIPX_GetLocalAdr
- #330 0x4d2c5 MPSTCleanup
- #331 0x4d1b5 MPSTInit
- #332 0x4e345 MPSTResultRequest
- #333 0x4e2c4 MPSTQueryRequest
- #334 0x260b2 MPSessOptionsSet
- #335 0x2104b MPSessOpenEx
- #336 0x4d68d MPSTUpdateName
- #337 0x4d5b0 MPSTSetDetail
- #338 0x4d74f MPSTDetailOff
- #339 0x4d808 MPSTDetailOn
- #340 0x150d2 MPErrorGet
- #341 0x21f5a MPCReqEx
- #342 0x6810 MPRegisterMonitorCallback
- #343 0x27763 MPSessGetLocalTlAddr
- #344 0x2783c MPSessGetRemoteTlAddr
- #345 0x2d9b1 MPIOGetTlAddr
- #350 0x18a20 NVTreeInit
- #351 0x18a58 NVTreeCleanup
- #352 0x1d4d0 NVTreeCreate
- #353 0x1d563 NVTreeDestroy
- #354 0x1d6e8 NVTreeEncode
- #355 0x1d64f NVTreeEncodeXDR
- #356 0x1d8d7 NVTreeDecode
- #357 0x1d825 NVTreeDecodeXDR
- #358 0x1d958 NVTreeCopy
- #359 0x1d990 NVTreeSetEx
- #360 0x1dc69 NVTreeSet
- #361 0x4b1c0 NVTreeGetEx
- #362 0xa0b0 MPEnumServers
- #363 0x4b3d1 NVTreeGetFirst
- #364 0xa970 MPFindServer
- #365 0x4b432 NVTreeCount
- #366 0x4b4a0 NVTreeDeleteEx
- #367 0x4b5c3 NVTreeDelete
- #368 0x18a90 NVTreeRegisterType
- #369 0x4b5f0 NVTreeToString
- #370 0x4b3a9 NVTreeGet
- #371 0xa5b0 MPQueryServer
- #372 0x4b3ff NVTreeGetNext
- #380 0x125ff MPGetTime
- #381 0x1267b MPGetLocalDate
- #382 0x12719 MPTimeToLocalDate
- #383 0x12591 MPLockCreate
- #384 0x122c9 MPLockDestroy
- #385 0x12261 MPLockLog
- #386 0x1226c MPUnlockLog
- #402 0x1bb0 MPAddResult
- #403 0x1b60 MPGetPlayerIdByAddr
- #404 0x1ef0 MPSaveData
- #405 0x22a0 MPRestoreData
- #406 0x27a0 MPRestoreUserData
- #410 0x10a60 MPCreateMuteList
- #411 0x10ac0 MPDestroyMuteList
- #412 0x10b10 MPGetMuteListSize
- #413 0x10b20 MPPurgeMuteList
- #414 0x10b70 MPFindIgnoramusIndex
- #415 0x10c10 MPAddNameToMuteList
- #416 0x10ca0 MPRemoveNameFromMuteList
- #417 0x10d20 MPEnumMuteList
- #418 0x10a30 MPSetMuteListGameHandle
- #420 0x10d80 MPCreateNameCache
- #421 0x10e40 MPDestroyNameCache
- #422 0x10ef0 MPPurgeNameCache
- #423 0x10fc0 MPSetNameCacheFlags
- #424 0x11070 MPSetAllNameCacheFlags
- #425 0x113f0 MPGetCachedNameByAddr
- #426 0x110f0 MPEnumNameCache
- #427 0x51565 xdr_MCP_BUDDY
- #428 0x5166c xdr_MCP_BUDDIES
- #429 0x51040 xdr_MCP_BUDDYLIST
- #430 0x5151e xdr_MCP_BUDDYLISTS
- #431 0x503c3 xdr_CLASS_CENSUS
- #432 0x7f50 MPSetGizmoGULPState
- #433 0x8080 MPGetGizmoGULPState
- #434 0x80a0 MPOpenGizmoGULP
- #435 0x80f0 MPCloseGizmoGULP
- #436 0x8130 MPWriteGizmoGULP
- #437 0x81d0 MPReadGizmoGULP
- #438 0x10850 MPLoadInternalBinaryObject
- #439 0xbb30 MPJoinGameByAddr
- #442 0x10830 MPAssertionFailure
- #443 0x107a0 MPAssertionFailureV
- #444 0x111c0 MPGetCachedInfoByAddr
- #445 0x113c0 MPGetCachedIDByAddr
- #446 0x11590 MPGetBitBucketPtr
- #447 0xbb50 MPJoinGameAsSpectator
- #448 0x11650 MPGetObscenityCount
- #449 0x11660 MPGetObscenity
- #450 0xe850 MPPostLobbyData
- #451 0x2f30 MPPostGameData
- #452 0x3030 MPFetchGameData
- #453 0x3340 MPSubscribeGameData
- #454 0x3530 MPUnsubscribeGameData
- #460 0xfbd0 MPFlushTracingFile
- #480 0x6f50 MPDFOpenGULP
- #482 0x75e0 MPWriteGULPEx

## Resources

DIALOG x1, STRING x13, VERSION x1
