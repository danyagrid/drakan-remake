# Drakan/Drakan_AiO_Patch_Final2.170/Drakan/natpmp.dll

| Field | Value |
|---|---|
| category | community addition (third-party library, AiO 2.170) |
| format | PE |
| size | 8192 |
| sha256 | c2664dd4bff925545d4d2df3b498820ea5500610054fa99b33204b45225ffb15 |
| machine | x86 (i386) |
| dll | True |
| timestamp | 2019-03-02 18:10:55 UTC |
| linker | 6.00 |
| subsystem | Windows GUI |
| image_base | 0x68600000 |
| entry_rva | 0x1985 |
| entry_section | .text |
| packing | none |
| debug | None |

## Version information

- FileVersion(fixed): 1.0.0.0
- ProductVersion(fixed): 1.0.0.0
- CompanyName: Thomas BERNARD
- FileDescription: NAT-PMP Library
- FileVersion: 1, 0, 0, 0
- InternalName: natpmp
- LegalCopyright: Copyright © 2007 - 2018 Thomas BERNARD
- OriginalFilename: natpmp.dll
- ProductName: NAT-PMP Library
- ProductVersion: 1, 0, 0, 0
- Comments: Client library implementing port forwarding functionality using NAT-PMP protocol.

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0xa48 | 0xc00 | 5.943 | 0x60000020 |
| .rdata | 0x2000 | 0x2df | 0x400 | 3.478 | 0x40000040 |
| .data | 0x3000 | 0x234 | 0x400 | 3.036 | 0xc0000040 |
| .rsrc | 0x4000 | 0x418 | 0x600 | 2.461 | 0x40000040 |
| .reloc | 0x5000 | 0xf2 | 0x200 | 2.639 | 0x42000040 |

## Rich header (product id, build, count)

- 14 / 7299 x2
- 10 / 8047 x5
- 4 / 8047 x2
- 93 / 4035 x7
- 1 / 0 x20
- 48 / 9044 x3
- 6 / 1735 x1
- 4 / 8447 x1

## Imports

- **KERNEL32.dll** (2): GetSystemTimeAsFileTime, DisableThreadLibraryCalls
- **iphlpapi.dll** (1): GetBestRoute
- **WS2_32.dll** (11): #19, #14, #3, #15, #17, #23, #10, #9, #4, #11, #111
- **MSVCRT.dll** (4): _adjust_fdiv, malloc, _initterm, free

## Exports (natpmp.dll)

- #1 0x1140 closenatpmp
- #2 0x1200 getnatpmprequesttimeout
- #3 0x1050 initnatpmp
- #4 0x1330 readnatpmpresponse
- #5 0x14d0 readnatpmpresponseorretry
- #6 0x12b0 sendnewportmappingrequest
- #7 0x1280 sendpublicaddressrequest
- #8 0x15d0 strnatpmperr

## Resources

VERSION x1
