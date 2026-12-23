# Drakan/Drakan_AiO_Patch_Final2.170/Drakan/miniupnpc.dll

| Field | Value |
|---|---|
| category | community addition (third-party library, AiO 2.170) |
| format | PE |
| size | 36352 |
| sha256 | f9b1bc1d6d3589f0e14dda4d3f46dba8419a42534637cb28c3213dba92a81bcb |
| machine | x86 (i386) |
| dll | True |
| timestamp | 2019-03-10 19:15:32 UTC |
| linker | 6.00 |
| subsystem | Windows GUI |
| image_base | 0x65800000 |
| entry_rva | 0x70e7 |
| entry_section | .text |
| packing | none |
| debug | None |

## Version information

- FileVersion(fixed): 1.0.0.0
- ProductVersion(fixed): 1.0.0.0
- CompanyName: Thomas BERNARD
- FileDescription: MiniUPnPc Library
- FileVersion: 1, 0, 0, 0
- InternalName: miniupnpc
- LegalCopyright: Copyright © 2007 - 2019 Thomas BERNARD
- OriginalFilename: miniupnpc.dll
- ProductName: MiniUPnPc Library
- ProductVersion: 1, 0, 0, 0
- Comments: Client library implementing UPnP protocol.

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x61b0 | 0x6200 | 6.424 | 0x60000020 |
| .rdata | 0x8000 | 0xa2b | 0xc00 | 4.669 | 0x40000040 |
| .data | 0x9000 | 0xf94 | 0x1000 | 5.156 | 0xc0000040 |
| .rsrc | 0xa000 | 0x3e0 | 0x400 | 3.199 | 0x40000040 |
| .reloc | 0xb000 | 0x680 | 0x800 | 5.687 | 0x42000040 |

## Rich header (product id, build, count)

- 12 / 7291 x1
- 10 / 8047 x5
- 4 / 8047 x2
- 95 / 4035 x1
- 93 / 4035 x7
- 1 / 0 x57
- 48 / 9044 x13
- 6 / 1735 x1
- 4 / 8447 x1

## Imports

- **KERNEL32.dll** (8): FreeLibrary, LoadLibraryA, GetSystemDirectoryA, GetProcAddress, HeapFree, HeapAlloc, GetProcessHeap, DisableThreadLibraryCalls
- **iphlpapi.dll** (2): GetIpAddrTable, GetBestInterface
- **WS2_32.dll** (21): #18, #6, #21, #2, #20, #19, #56, #15, #51, #9, #55, #11, #52, #8, #12, #112, #4, #3, #23, #111, #16
- **MSVCRT.dll** (24): _adjust_fdiv, _initterm, strncmp, sscanf, perror, strstr, realloc, __mb_cur_max, _isctype, _pctype, atoi, memmove, _strdup, malloc, sprintf, strchr, strtoul, calloc, _memicmp, free, _snprintf, fprintf, _iob, strncpy

## Exports (miniupnpc.dll)

- #1 0x4e10 FreePortListing
- #2 0x3540 FreeUPNPUrls
- #3 0x32e0 GetUPNPUrls
- #4 0x4b90 ParsePortListing
- #5 0x3590 UPNPIGD_IsConnected
- #6 0x5770 UPNP_AddAnyPortMapping
- #7 0x6520 UPNP_AddPinhole
- #8 0x55d0 UPNP_AddPortMapping
- #9 0x68f0 UPNP_CheckPinholeWorking
- #10 0x6810 UPNP_DeletePinhole
- #11 0x5940 UPNP_DeletePortMapping
- #12 0x5a50 UPNP_DeletePortMappingRange
- #13 0x52b0 UPNP_GetConnectionTypeInfo
- #14 0x54d0 UPNP_GetExternalIPAddress
- #15 0x6270 UPNP_GetFirewallStatus
- #16 0x5b90 UPNP_GetGenericPortMappingEntry
- #17 0x39e0 UPNP_GetIGDFromUrl
- #18 0x53a0 UPNP_GetLinkLayerMaxBitRates
- #19 0x6100 UPNP_GetListOfPortMappings
- #20 0x6390 UPNP_GetOutboundPinholeTimeout
- #21 0x6a10 UPNP_GetPinholePackets
- #22 0x5df0 UPNP_GetPortMappingNumberOfEntries
- #23 0x5ed0 UPNP_GetSpecificPortMappingEntry
- #24 0x5140 UPNP_GetStatusInfo
- #25 0x4fc0 UPNP_GetTotalBytesReceived
- #26 0x4f20 UPNP_GetTotalBytesSent
- #27 0x50c0 UPNP_GetTotalPacketsReceived
- #28 0x5040 UPNP_GetTotalPacketsSent
- #29 0x3610 UPNP_GetValidIGD
- #30 0x6710 UPNP_UpdatePinhole
- #31 0x6b20 freeUPNPDevlist
- #32 0x4330 miniwget
- #33 0x46f0 miniwget_getaddr
- #34 0x2e40 parserootdesc
- #35 0x2220 ssdpDiscoverDevices
- #36 0x6b50 strupnperror
- #37 0x3210 upnpDiscover
- #38 0x3250 upnpDiscoverAll
- #39 0x3290 upnpDiscoverDevice
- #40 0x31d0 upnpDiscoverDevices

## Resources

VERSION x1
