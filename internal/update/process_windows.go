package update

import (
	"golang.org/x/sys/windows"
	"os/exec"
	"syscall"

	msg "codex-deck/internal/message"
)

func hideProcess(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: windows.CREATE_NO_WINDOW}
}
func waitParent(pid int) error {
	handle, err := windows.OpenProcess(windows.SYNCHRONIZE, false, uint32(pid))
	if err == windows.ERROR_INVALID_PARAMETER {
		return nil
	}
	if err != nil {
		return err
	}
	defer windows.CloseHandle(handle)
	result, err := windows.WaitForSingleObject(handle, 60_000)
	if err != nil {
		return err
	}
	if result != windows.WAIT_OBJECT_0 {
		return msg.WaitForExit.Err()
	}
	return nil
}
