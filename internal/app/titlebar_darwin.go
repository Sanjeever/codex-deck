package app

/*
#cgo CFLAGS: -x objective-c -fblocks
#cgo LDFLAGS: -framework Cocoa
#import <Cocoa/Cocoa.h>

static void titlebarDoubleClick(void) {
    dispatch_async(dispatch_get_main_queue(), ^{
        NSWindow *window = NSApp.mainWindow;
        if (!window || window.styleMask & NSWindowStyleMaskFullScreen) return;
        NSString *action = [NSUserDefaults.standardUserDefaults stringForKey:@"AppleActionOnDoubleClick"];
        if ([action isEqualToString:@"Minimize"]) {
            [window performMiniaturize:nil];
        } else if ([action isEqualToString:@"Fill"]) {
            static NSRect previous;
            NSRect visible = window.screen.visibleFrame;
            if (NSEqualRects(window.frame, visible) && !NSIsEmptyRect(previous)) {
                [window setFrame:previous display:YES animate:YES];
                previous = NSZeroRect;
            } else {
                previous = window.frame;
                [window setFrame:visible display:YES animate:YES];
            }
        } else if (!action || [action isEqualToString:@"Maximize"]) {
            [window performZoom:nil];
        }
    });
}
*/
import "C"

func (a *App) TitlebarDoubleClick() { C.titlebarDoubleClick() }
