# Drakan/Drakan_AiO_Patch_Final2.170/Drakan/dinput.dll

| Field | Value |
|---|---|
| category | community wrapper DLL (AiO 2.170) |
| format | PE |
| size | 36864 |
| sha256 | 91665b8aa2569597f5d943cee33c74dec7f4d2d64519a7236689b860ff265ddc |
| machine | x86 (i386) |
| dll | True |
| timestamp | 2019-03-14 19:44:30 UTC |
| linker | 6.00 |
| subsystem | Windows GUI |
| image_base | 0x67000000 |
| entry_rva | 0x59ca |
| entry_section | .text |
| packing | none |
| debug | None |

## Version information

- FileVersion(fixed): 1.0.0.0
- ProductVersion(fixed): 1.0.0.0
- CompanyName: UCyborg
- FileDescription: Drakan: OOTF Patch Library
- FileVersion: 1, 0, 0, 0
- InternalName: Arokh
- LegalCopyright: Copyright © 2015 - 2018 UCyborg
- OriginalFilename: dinput.dll
- ProductName: Drakan AiO Patch
- ProductVersion: 1, 0, 0, 0
- Comments: Implements various functional enhancements for Drakan: Order of the Flame.

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x4c9b | 0x4e00 | 6.381 | 0x60000020 |
| .rdata | 0x6000 | 0x1dc1 | 0x1e00 | 4.925 | 0x40000040 |
| .data | 0x8000 | 0xf54 | 0xc00 | 4.905 | 0xc0000040 |
| .rsrc | 0x9000 | 0x408 | 0x600 | 2.405 | 0x40000040 |
| .reloc | 0xa000 | 0xdc0 | 0xe00 | 6.170 | 0x42000040 |

## Rich header (product id, build, count)

- 14 / 7299 x4
- 10 / 8047 x4
- 4 / 8047 x2
- 29 / 9254 x2
- 19 / 8034 x3
- 11 / 8168 x3
- 93 / 4035 x11
- 1 / 0 x94
- 48 / 9044 x1
- 6 / 1735 x1
- 4 / 8447 x1

## Imports

- **KERNEL32.dll** (39): CloseHandle, WaitForSingleObject, CreateEventA, ResumeThread, CreateMutexA, CreateThread, ReleaseMutex, Sleep, QueryPerformanceCounter, VirtualProtect, WritePrivateProfileStringA, GetProcAddress, GetModuleHandleA, GetPrivateProfileStringA, QueryPerformanceFrequency, GetPrivateProfileIntA, CopyFileA, SetErrorMode, CreateDirectoryA, FreeLibrary, LoadLibraryA, GetFileAttributesA, UnmapViewOfFile, GetFileSize, MapViewOfFile, CreateFileMappingA, CreateFileA, GetModuleFileNameA, GetPrivateProfileSectionA, GetSystemDirectoryA, DisableThreadLibraryCalls, RaiseException, InterlockedExchange, LocalAlloc, GetLastError, OutputDebugStringA, GetCurrentProcess, FlushInstructionCache, SetLastError
- **USER32.dll** (3): MessageBoxA, SetWindowLongA, GetSystemMetrics
- **DDRAW.dll** (1): DirectDrawCreate
- **imagehlp.dll** (1): CheckSumMappedFile
- **WINMM.dll** (1): timeGetTime
- **WS2_32.dll** (8): #19, #16, #15, #111, #12, #22, WSAWaitForMultipleEvents, WSAEventSelect
- **MSVCRT.dll** (21): strncmp, _adjust_fdiv, _initterm, memcpy, _vsnprintf, free, malloc, atoi, _itoa, _except_handler3, sprintf, strchr, _strnicmp, realloc, _stricmp, strrchr, memmove, atof, qsort, ??3@YAXPAX@Z, ??2@YAPAXI@Z

## Exports (dinput.dll)

- #1 0x3d70 DirectInputCreateA
- #2 0x3db0 DirectInputCreateEx
- #3 0x3df0 DirectInputCreateW
- #4 0x3e30 DllCanUnloadNow
- #5 0x3e40 DllGetClassObject

## Resources

VERSION x1
