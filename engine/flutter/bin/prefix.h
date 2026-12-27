// Incluído em cada arquivo Objective-C dos plugins: o que o SDK da Apple tem e o do motor não.
#ifdef __OBJC__
#import <Foundation/Foundation.h>
#import <CoreFoundation/CoreFoundation.h>
@protocol NSPortDelegate <NSObject> @end
#endif
