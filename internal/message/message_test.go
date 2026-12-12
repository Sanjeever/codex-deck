package message

import (
	"errors"
	"reflect"
	"testing"
)

func TestLocalizedError(t *testing.T) {
	defer SetLanguage(Language())
	SetLanguage("en")
	cause := errors.New("read {{detail}}")
	err := ReadConfig.Err(cause)
	if !errors.Is(err, cause) || err.Error() != "Could not read configuration: read {{detail}}" {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(FormatError(err), map[string]any{"code": ReadConfig, "params": map[string]string{"value": cause.Error()}}) {
		t.Fatal(FormatError(err))
	}
	SetLanguage("zh-CN")
	if err.Error() != "读取配置失败: read {{detail}}" {
		t.Fatal(err)
	}
}
