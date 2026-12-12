package app

import (
	"codex-deck/internal/deck"
	"github.com/wailsapp/wails/v2/pkg/runtime"

	msg "codex-deck/internal/message"
)

func (a *App) ImportAuth() (*deck.AuthImportPreview, error) {
	s, err := a.backend()
	if err != nil {
		return nil, err
	}
	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: msg.ImportAuth.Text(), DefaultFilename: "auth.json", ShowHiddenFiles: true,
		Filters: []runtime.FileFilter{{DisplayName: msg.AuthFile.Text(), Pattern: "*.json"}},
	})
	if err != nil || path == "" {
		return nil, err
	}
	preview, err := s.PrepareAuthImport(path)
	if err != nil {
		return nil, err
	}
	if !preview.Existing {
		if err := s.ConfirmAuthImport(preview.ID); err != nil {
			s.CancelAuthImport()
			return nil, err
		}
	}
	return &preview, nil
}

func (a *App) ConfirmAuthImport(id string) error {
	s, err := a.backend()
	if err != nil {
		return err
	}
	return s.ConfirmAuthImport(id)
}

func (a *App) CancelAuthImport() error {
	s, err := a.backend()
	if err != nil {
		return err
	}
	s.CancelAuthImport()
	return nil
}

func (a *App) ExportAuth(id string) (bool, error) {
	s, err := a.backend()
	if err != nil {
		return false, err
	}
	path, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		Title: msg.ExportAuth.Text(), DefaultFilename: "auth.json", ShowHiddenFiles: true, CanCreateDirectories: true,
		Filters: []runtime.FileFilter{{DisplayName: msg.AuthFile.Text(), Pattern: "*.json"}},
	})
	if err != nil || path == "" {
		return false, err
	}
	cliTarget, err := s.IsCLIAuthPath(path)
	if err != nil {
		return false, err
	}
	if cliTarget {
		choice, err := runtime.MessageDialog(a.ctx, runtime.MessageDialogOptions{
			Type: runtime.WarningDialog, Title: msg.OverwriteCLI.Text(), Message: msg.OverwriteWarning.Text(),
			Buttons: []string{msg.Cancel.Text(), msg.ConfirmOverwrite.Text()}, DefaultButton: msg.Cancel.Text(), CancelButton: msg.Cancel.Text(),
		})
		if err != nil || choice != msg.ConfirmOverwrite.Text() {
			return false, err
		}
	}
	if err := s.ExportAuth(id, path, cliTarget); err != nil {
		return false, err
	}
	return true, nil
}
