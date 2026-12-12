package message

import "testing"

func TestResolveLanguage(t *testing.T) {
	for _, tt := range []struct {
		locales []string
		want    string
	}{
		{nil, "en"},
		{[]string{"de", "zh_Hans_CN", "en"}, "zh-CN"},
		{[]string{"zh-SG"}, "zh-CN"},
		{[]string{"en-US", "zh-CN"}, "en"},
		{[]string{"zh-Hant", "fr"}, "en"},
	} {
		if got := resolve(tt.locales); got != tt.want {
			t.Errorf("%v: got %q, want %q", tt.locales, got, tt.want)
		}
	}
}
