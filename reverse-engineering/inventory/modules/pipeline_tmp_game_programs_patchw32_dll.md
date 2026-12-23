# pipeline/tmp/game/programs/patchw32.dll

| Field | Value |
|---|---|
| category | retail disc, third-party bundled (online service client / installer) |
| format | PE |
| size | 141824 |
| sha256 | 8b57b9e22b269230a19d81fad3330a666bfe1026e14419dfd99b995fcc99d109 |
| machine | x86 (i386) |
| dll | True |
| timestamp | 1997-12-05 17:18:10 UTC |
| linker | 2.55 |
| subsystem | Windows GUI |
| image_base | 0x10000000 |
| entry_rva | 0x133c2 |
| entry_section | .text |
| packing | none |
| debug | None |

## Version information

- FileVersion(fixed): 4.10.0.0
- ProductVersion(fixed): 4.10.0.0
- CompanyName: Pocket Soft, Inc.
- FileDescription: .RTPatch Executable
- FileVersion: 4.10
- InternalName: 2	ProductName
- LegalCopyright: (C) Copyright Pocket Soft, Inc., 1997. All Rights Reserved.
- ProductName: .RTPatch
- ProductVersion: 4.10

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x1a9e1 | 0x1aa00 | 6.446 | 0x60000020 |
| .bss | 0x1c000 | 0x2dc4 | 0x0 | 0.000 | 0xc0000080 |
| .rdata | 0x1f000 | 0xe1 | 0x200 | 2.923 | 0x40000040 |
| .data | 0x20000 | 0x4430 | 0x4600 | 4.118 | 0xc0000040 |
| .idata | 0x25000 | 0x9ce | 0xa00 | 5.232 | 0xc0000040 |
| .edata | 0x26000 | 0x121 | 0x200 | 3.273 | 0x40000040 |
| .rsrc | 0x27000 | 0x2d8 | 0x400 | 2.552 | 0x40000040 |
| .reloc | 0x28000 | 0x2250 | 0x2400 | 6.526 | 0x42000040 |

## Imports

- **USER32.dll** (6): wsprintfA, OemToCharA, PeekMessageA, TranslateMessage, DispatchMessageA, wvsprintfA
- **ADVAPI32.dll** (2): GetFileSecurityW, SetFileSecurityW
- **KERNEL32.dll** (82): SetFileApisToOEM, WideCharToMultiByte, CreateProcessA, MultiByteToWideChar, GetVersion, SetEnvironmentVariableA, CreateMutexA, CloseHandle, SetFileApisToANSI, ReleaseMutex, AreFileApisANSI, WaitForSingleObject, GetDiskFreeSpaceA, CreateFileMappingA, GetFileSize, CreateFileA, CreateFileW, GetSystemInfo, MapViewOfFile, UnmapViewOfFile, SetEndOfFile, SetFilePointer, GetVolumeInformationA, FindClose, FindNextFileW, FindFirstFileW, FindFirstFileA, FindNextFileA, FileTimeToDosDateTime, FileTimeToLocalFileTime, LocalFileTimeToFileTime, DosDateTimeToFileTime, SetFileAttributesA, SetFileAttributesW, SetFileTime, GetFileAttributesA, GetFileAttributesW, GetShortPathNameW, GetFullPathNameW, GetShortPathNameA, GetFullPathNameA, RaiseException, DeleteFileW, GetCPInfo, GetTimeZoneInformation, GetCurrentProcessId, GetModuleFileNameA, GetModuleHandleA, GetLocalTime, GetLastError, RemoveDirectoryW, RemoveDirectoryA, GetCurrentDirectoryA, SetCurrentDirectoryA, RtlUnwind, ExitProcess, GetEnvironmentStrings, GetCommandLineA, FileTimeToSystemTime, GetDriveTypeW, GetDriveTypeA, SetStdHandle, GetFileType, ReadFile, DeleteFileA, MoveFileW, MoveFileA, GetCurrentDirectoryW, GetLogicalDrives, SetEnvironmentVariableW, SetCurrentDirectoryW, CreateDirectoryW, CreateDirectoryA, WriteFile, VirtualFree, VirtualAlloc, GetProcAddress, FlushFileBuffers, GetStdHandle, GetStartupInfoA, GetACP, GetOEMCP

## Exports (PATCHW32.dll)

- #1 0x76f0 RTPatchApply32@12
- #2 0x78c0 RTPatchSetOpen@8
- #3 0x78f0 RTPatchSetDirWalk@8
- #4 0x7920 RTPatchSetCreate@8
- #5 0x7950 RTPatchSetDelete@8
- #6 0x7980 RTPatchSetRename@8
- #7 0x79b0 RTPatchSetAttribSet@8
- #8 0x79e0 RTPatchSetAttribGet@8

## Resources

VERSION x1
