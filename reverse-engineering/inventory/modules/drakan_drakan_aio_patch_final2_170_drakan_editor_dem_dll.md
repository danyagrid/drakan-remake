# Drakan/Drakan_AiO_Patch_Final2.170/Drakan/Editor/DEM.dll

| Field | Value |
|---|---|
| category | official editing tools, community-patched (AiO 2.170) |
| format | PE |
| size | 2164736 |
| sha256 | 1ecf5eea272465812b8db46f268fda8c7007da2f6882ca98b047e1bc1d57ad5e |
| machine | x86 (i386) |
| dll | True |
| timestamp | 1970-01-01 00:00:00 UTC |
| linker | 3.04 |
| subsystem | Windows GUI |
| image_base | 0x10000000 |
| entry_rva | 0x158bf0 |
| entry_section | .text |
| packing | none |
| debug | None |

## Sections

| Name | VA | Virtual size | Raw size | Entropy | Flags |
|---|---|---|---|---|---|
| .text | 0x1000 | 0x157c40 | 0x157e00 | 6.079 | 0x60000020 |
| .data | 0x159000 | 0x19044 | 0x19200 | 4.453 | 0xc0000040 |
| .rdata | 0x173000 | 0x51dcc | 0x51e00 | 5.699 | 0x40000040 |
| .bss | 0x1c5000 | 0x46184 | 0x0 | 0.000 | 0xc0000080 |
| .CRT | 0x20c000 | 0x4 | 0x200 | -0.000 | 0xc0000040 |
| .idata | 0x20d000 | 0x2bf3 | 0x2c00 | 5.247 | 0xc0000040 |
| .edata | 0x210000 | 0x4c | 0x200 | 0.604 | 0x40000040 |
| .rsrc | 0x211000 | 0x30f70 | 0x31000 | 6.202 | 0xc0000040 |
| .reloc | 0x242000 | 0x19574 | 0x19600 | 6.412 | 0x42000040 |

## Imports

- **kernel32.dll** (101): GetLastError, SetLastError, GetTickCount, ExitProcess, GetStartupInfoA, GetStdHandle, GetCommandLineA, GetCurrentProcessId, GetCurrentThreadId, GetModuleFileNameA, GetModuleHandleA, WriteFile, ReadFile, CloseHandle, SetFilePointer, GetFileSize, SetEndOfFile, FreeLibrary, GetSystemInfo, LoadLibraryA, GetProcAddress, DeleteFileW, CreateFileW, GetFileAttributesW, SetCurrentDirectoryW, GetCurrentDirectoryW, GetFullPathNameW, GetConsoleMode, GetConsoleOutputCP, GetOEMCP, GetProcessHeap, HeapAlloc, HeapFree, TlsAlloc, TlsFree, TlsGetValue, TlsSetValue, CreateThread, ExitThread, LocalAlloc, LocalFree, Sleep, SuspendThread, ResumeThread, TerminateThread, WaitForSingleObject, SetThreadPriority, GetThreadPriority, CreateEventA, ResetEvent, SetEvent, InitializeCriticalSection, DeleteCriticalSection, EnterCriticalSection, LeaveCriticalSection, TryEnterCriticalSection, MultiByteToWideChar, WideCharToMultiByte, GetACP, GetConsoleCP, SetUnhandledExceptionFilter, EnumResourceTypesA, EnumResourceNamesA, EnumResourceLanguagesA, FindResourceA, FindResourceExA, LoadResource, SizeofResource, LockResource, FreeResource, GetEnvironmentStringsA, FreeEnvironmentStringsA, FormatMessageA, GlobalAddAtomA, GetWindowsDirectoryA, GetVersionExA, CompareStringA, GetLocaleInfoA, GetDateFormatA, EnumCalendarInfoA, GetEnvironmentStringsW, FreeEnvironmentStringsW, FormatMessageW, GetModuleFileNameW, GetCommandLineW, CompareStringW, GetLocaleInfoW, GlobalAlloc, GlobalReAlloc, GlobalSize, GlobalLock, GlobalUnlock, VirtualFree, GetExitCodeProcess, GlobalDeleteAtom, MulDiv, GetLocalTime, PeekNamedPipe, GetThreadLocale, SetThreadLocale, GetUserDefaultLCID
- **oleaut32.dll** (16): SysAllocStringLen, SysFreeString, SysReAllocStringLen, SafeArrayCreate, SafeArrayRedim, SafeArrayGetUBound, SafeArrayGetLBound, SafeArrayAccessData, SafeArrayUnaccessData, SafeArrayGetElement, SafeArrayPutElement, SafeArrayPtrOfIndex, VariantChangeTypeEx, VariantClear, VariantCopy, VariantInit
- **user32.dll** (172): MessageBoxA, CharUpperBuffW, CharLowerBuffW, SendMessageA, PostMessageA, DefWindowProcA, CallWindowProcA, RegisterClassA, UnregisterClassA, GetClassInfoA, CreateWindowExA, RegisterClipboardFormatA, GetClipboardFormatNameA, CharToOemA, CharUpperA, CharUpperBuffA, CharLowerA, CharLowerBuffA, GetMenuItemInfoA, SetPropA, GetPropA, RemovePropA, EnumPropsA, GetWindowLongA, SetWindowLongA, GetClassLongA, SetClassLongA, GetClassNameA, LoadBitmapA, LoadCursorA, LoadIconA, LoadImageA, SystemParametersInfoA, DispatchMessageW, PeekMessageW, SendMessageW, DefWindowProcW, CallWindowProcW, RegisterClassW, UnregisterClassW, GetClassInfoW, CreateWindowExW, InsertMenuItemW, GetMenuItemInfoW, SetMenuItemInfoW, DrawTextW, DrawStateW, SetWindowTextW, GetWindowTextW, GetWindowTextLengthW, MessageBoxW, GetWindowLongW, SetWindowLongW, TranslateMessage, PostQuitMessage, GetDoubleClickTime, IsWindow, IsMenu, DestroyWindow, ShowWindow, ShowWindowAsync, ShowOwnedPopups, SetWindowPos, GetWindowPlacement, SetWindowPlacement, BeginDeferWindowPos, DeferWindowPos, EndDeferWindowPos, IsWindowVisible, IsIconic, BringWindowToTop, IsZoomed, OpenClipboard, CloseClipboard, SetClipboardData, GetClipboardData, CountClipboardFormats, EnumClipboardFormats, EmptyClipboard, IsClipboardFormatAvailable, SetFocus, GetActiveWindow, GetFocus, GetKeyState, GetCapture, SetCapture, ReleaseCapture, MsgWaitForMultipleObjects, SetTimer, KillTimer, EnableWindow, IsWindowEnabled, GetSystemMetrics, GetMenu, SetMenu, DrawMenuBar, GetSystemMenu, CreateMenu, CreatePopupMenu, DestroyMenu, EnableMenuItem, GetSubMenu, GetMenuItemCount, RemoveMenu, DeleteMenu, UpdateWindow, SetActiveWindow, GetForegroundWindow, SetForegroundWindow, WindowFromDC, GetDC, GetDCEx, GetWindowDC, ReleaseDC, BeginPaint, EndPaint, GetUpdateRect, SetWindowRgn, InvalidateRect, InvalidateRgn, RedrawWindow, ScrollWindowEx, ShowScrollBar, EnableScrollBar, GetClientRect, GetWindowRect, AdjustWindowRectEx, MessageBeep, SetCursorPos, SetCursor, GetCursorPos, CreateCaret, DestroyCaret, HideCaret, ShowCaret, SetCaretPos, GetCaretPos, ClientToScreen, ScreenToClient, MapWindowPoints, WindowFromPoint, GetSysColor, GetSysColorBrush, SetSysColors, DrawFocusRect, FillRect, FrameRect, SetRect, InflateRect, IntersectRect, OffsetRect, GetDesktopWindow, GetParent, SetParent, EnumThreadWindows, GetTopWindow, GetWindowThreadProcessId, GetLastActivePopup, GetWindow, CallNextHookEx, DestroyCursor, DestroyIcon, CopyImage, CreateIconIndirect, GetIconInfo, SetScrollInfo, GetScrollInfo, DrawEdge, DrawFrameControl, TrackPopupMenuEx, ChildWindowFromPointEx, FlashWindowEx
- **ole32.dll** (5): OleInitialize, OleUninitialize, CoCreateInstance, CoTaskMemAlloc, CoTaskMemFree
- **gdi32.dll** (108): CreateFontIndirectA, EnumFontFamiliesA, GetCharABCWidthsA, GetTextExtentPointA, GetTextMetricsA, GetObjectA, ExtTextOutA, CreateFontIndirectW, EnumFontFamiliesExW, GetCharABCWidthsW, GetTextExtentPoint32W, GetTextExtentExPointW, GetObjectW, TextOutW, ExtTextOutW, GetRandomRgn, Arc, BitBlt, Chord, CombineRgn, CreateBitmap, CreateBrushIndirect, CreateCompatibleBitmap, CreateCompatibleDC, CreateDIBitmap, CreateEllipticRgn, CreatePen, CreatePenIndirect, CreatePatternBrush, CreateRectRgn, CreateRoundRectRgn, CreateSolidBrush, DeleteDC, DeleteObject, Ellipse, EqualRgn, ExcludeClipRect, ExtCreateRegion, ExtFloodFill, FillRgn, GetROP2, GetBkColor, GetBitmapBits, GetClipBox, GetClipRgn, GetCurrentObject, GetDeviceCaps, GetDIBits, GetMapMode, GetObjectType, GetPixel, GetRegionData, GetRgnBox, GetStockObject, GetTextAlign, GetTextColor, GetViewportExtEx, GetViewportOrgEx, GetWindowExtEx, GetWindowOrgEx, IntersectClipRect, LineTo, MaskBlt, OffsetRgn, PatBlt, Pie, PaintRgn, PtInRegion, RectInRegion, RectVisible, Rectangle, RestoreDC, RealizePalette, RoundRect, SaveDC, SelectClipRgn, ExtSelectClipRgn, SelectObject, SelectPalette, SetBkColor, SetBkMode, SetMapMode, SetPixel, SetPolyFillMode, StretchBlt, SetRectRgn, SetROP2, SetStretchBltMode, SetTextCharacterExtra, SetTextColor, SetTextAlign, CreateDIBSection, SetArcDirection, ExtCreatePen, MoveToEx, CreatePolygonRgn, DPtoLP, LPtoDP, Polygon, Polyline, PolyBezier, SetViewportExtEx, SetViewportOrgEx, SetWindowExtEx, SetWindowOrgEx, OffsetViewportOrgEx, SetBrushOrgEx, GetDCOrgEx
- **version.dll** (3): GetFileVersionInfoSizeA, GetFileVersionInfoA, VerQueryValueA
- **shell32.dll** (6): DragQueryFileA, DragQueryFileW, DragFinish, DragAcceptFiles, SHGetPathFromIDListW, SHBrowseForFolderW
- **comctl32.dll** (19): InitCommonControls, ImageList_Create, ImageList_Destroy, ImageList_GetImageCount, ImageList_SetImageCount, ImageList_Add, ImageList_Replace, ImageList_AddMasked, ImageList_DrawEx, ImageList_DrawIndirect, ImageList_Remove, ImageList_Copy, ImageList_BeginDrag, ImageList_EndDrag, ImageList_DragEnter, ImageList_DragLeave, ImageList_DragMove, ImageList_DragShowNolock, _TrackMouseEvent
- **comdlg32.dll** (2): CommDlgExtendedError, GetOpenFileNameW

## Exports (DEM_IMPORTER.dll)

- #1 0x2b00 DIM

## Resources

CURSOR x26, ICON x6, DIALOG x1, RCDATA x42, GROUP_CURSOR x12, GROUP_ICON x1, MANIFEST x1
