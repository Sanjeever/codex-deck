//go:build darwin || linux

package app

import "context"

func prepareHiddenWindow(context.Context) error { return nil }
