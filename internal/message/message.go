package message

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"strings"
)

type Key string

//go:embed en.json
var englishJSON []byte

//go:embed zh-CN.json
var chineseJSON []byte

func catalog(data []byte) map[Key]string {
	var texts map[Key]string
	if err := json.Unmarshal(data, &texts); err != nil {
		panic(err)
	}
	return texts
}

var catalogs = map[string]map[Key]string{"en": catalog(englishJSON), "zh-CN": catalog(chineseJSON)}

// 旧状态文件保存完整提示，匹配范围限定为应用写入的固定消息。
func LocalizeSaved(text string, keys ...Key) string {
	if text == "" {
		return ""
	}
	for _, key := range keys {
		if text == catalogs["zh-CN"][key] || text == catalogs["en"][key] {
			return key.Text()
		}
	}
	return text
}

func (k Key) Text(args ...any) string {
	text, ok := catalogs[Language()][k]
	if !ok {
		panic("missing translation: " + k)
	}
	if len(args) == 0 {
		return text
	}
	// 一次替换，避免把外部错误或文件名中的插值标记再次展开。
	return strings.NewReplacer("{{value}}", fmt.Sprint(args[0]), "{{detail}}", detail(args)).Replace(text)
}

func detail(args []any) string {
	if len(args) > 1 {
		return fmt.Sprint(args[1])
	}
	return ""
}

type Error struct {
	code Key
	args []any
}

func (k Key) Err(args ...any) error { return &Error{code: k, args: args} }
func (e *Error) Error() string      { return e.code.Text(e.args...) }
func (e *Error) Unwrap() error {
	if len(e.args) == 0 {
		return nil
	}
	cause, _ := e.args[len(e.args)-1].(error)
	return cause
}

// 仅传递可展示文本，不能把错误对象或内部字段序列化给 WebView。
func FormatError(err error) any {
	e, ok := err.(*Error)
	if !ok {
		return err.Error()
	}
	params := map[string]string{}
	if len(e.args) > 0 {
		params["value"] = fmt.Sprint(e.args[0])
	}
	if len(e.args) > 1 {
		params["detail"] = detail(e.args)
	}
	return map[string]any{"code": e.code, "params": params}
}
