# Drakan/Drakan_AiO_Patch_Final2.170/Drakan/Editor/dinput.dll

| Field | Value |
|---|---|
| category | official editing tools, community-patched (AiO 2.170) |
| format | PE |
| size | 17920 |
| sha256 | c22fb1b720d321e6a257a6aaa7112980b9d8c38020a9013a3fba58ffcdb79f12 |
| machine | x86 (i386) |
| dll | True |
| timestamp | 2019-03-09 22:58:10 UTC |
| linker | 6.00 |
| subsystem | Windows GUI |
| image_base | 0x67000000 |
| entry_rva | 0x287f |
| entry_section | .text |
| packing | none |
| debug | None |

## Version information

- FileVersion(fixed): 1.0.0.0
- ProductVersion(fixed): 1.0.0.0
- CompanyName: UCyborg
- FileDescription: Drakan Engine Patch Library
- FileVersion: 1, 0, 0, 0
- InternalName: Arokh
- LegalCopyright: Copyright © 2016 - 2018 UCyborg
- OriginalFilename: dinput.dll
- ProductName: Drakan AiO Patch
- ProductVersion: 1, 0, 0, 0
- Comments: Implements compatibility and CPU usage fixes for Drakan: Order of the Flame Level Editor 3D Engine.

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x1934 | 0x1a00 | 6.076 | 0x60000020 |
| .rdata | 0x3000 | 0x17b1 | 0x1800 | 4.594 | 0x40000040 |
| .data | 0x5000 | 0x614 | 0x200 | 4.359 | 0xc0000040 |
| .rsrc | 0x6000 | 0x438 | 0x600 | 2.510 | 0x40000040 |
| .reloc | 0x7000 | 0x724 | 0x800 | 4.974 | 0x42000040 |

## Rich header (product id, build, count)

- 14 / 7299 x3
- 10 / 8047 x4
- 4 / 8047 x2
- 19 / 8034 x3
- 29 / 9254 x2
- 93 / 4035 x9
- 1 / 0 x58
- 48 / 9044 x1
- 6 / 1735 x1
- 4 / 8447 x1

## Imports

- **KERNEL32.dll** (31): LoadLibraryA, GetProcAddress, VirtualProtect, GetModuleHandleA, QueryPerformanceFrequency, SetErrorMode, WaitForSingleObject, CreateProcessA, GetCommandLineA, GetPriorityClass, GetCurrentProcess, GetStartupInfoA, GetPrivateProfileStringA, SetEvent, GetLastError, Sleep, GetVersionExA, OutputDebugStringA, UnmapViewOfFile, GetFileSize, MapViewOfFile, CreateFileMappingA, CloseHandle, CreateFileA, GetModuleFileNameA, GetSystemDirectoryA, DisableThreadLibraryCalls, FlushInstructionCache, QueryPerformanceCounter, CreateEventA, SetLastError
- **USER32.dll** (1): WaitMessage
- **DDRAW.dll** (1): DirectDrawCreate
- **imagehlp.dll** (1): CheckSumMappedFile
- **WINMM.dll** (3): timeGetTime, timeBeginPeriod, timeEndPeriod
- **MSVCRT.dll** (12): _adjust_fdiv, qsort, floor, sprintf, atof, strrchr, ??3@YAXPAX@Z, ??2@YAPAXI@Z, memcpy, free, _initterm, malloc

## Exports (dinput.dll)

- #1 0x1230 DirectInputCreateA
- #2 0x1270 DirectInputCreateEx
- #3 0x12b0 DirectInputCreateW
- #4 0x12f0 DllCanUnloadNow
- #5 0x1300 DllGetClassObject

## Resources

VERSION x1
