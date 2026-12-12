package message

import (
	"strings"
	"sync/atomic"

	"github.com/jeandeaual/go-locale"
)

// 单实例应用的窗口、托盘和后台通知共用当前语言。
var english atomic.Bool

func Language() string {
	if english.Load() {
		return "en"
	}
	return "zh-CN"
}

func SetLanguage(preference string) {
	if preference == "" || preference == "auto" {
		locales, err := locale.GetLocales()
		if err != nil {
			locales = nil
		}
		preference = resolve(locales)
	}
	english.Store(preference == "en")
}

func resolve(locales []string) string {
	for _, tag := range locales {
		tag = strings.ToLower(strings.ReplaceAll(tag, "_", "-"))
		switch {
		case tag == "zh", tag == "zh-cn", tag == "zh-sg", tag == "zh-hans", strings.HasPrefix(tag, "zh-hans-"):
			return "zh-CN"
		case tag == "en", strings.HasPrefix(tag, "en-"):
			return "en"
		}
	}
	return "en"
}
