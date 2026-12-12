package message

import (
	"errors"
	"go/ast"
	"go/parser"
	"go/token"
	"reflect"
	"strconv"
	"testing"
)

func TestCatalogCoverage(t *testing.T) {
	file, err := parser.ParseFile(token.NewFileSet(), "keys.go", nil, 0)
	if err != nil {
		t.Fatal(err)
	}
	ast.Inspect(file, func(node ast.Node) bool {
		literal, ok := node.(*ast.BasicLit)
		if !ok || literal.Kind != token.STRING {
			return true
		}
		key, err := strconv.Unquote(literal.Value)
		if err != nil {
			t.Fatal(err)
		}
		for lang, texts := range catalogs {
			if texts[Key(key)] == "" {
				t.Errorf("%s: missing translation for %s", lang, key)
			}
		}
		return true
	})
}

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
