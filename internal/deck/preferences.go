package deck

import msg "codex-deck/internal/message"

func (s *Service) SavePreferences(preferences Preferences) error {
	s.CancelAutomatic()
	if err := validatePreferences(preferences); err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := s.store.Update(func(d *Data) error { d.Preferences = preferences; return nil }); err != nil {
		return err
	}
	s.autoBackup()
	return nil
}

func validatePreferences(p Preferences) error {
	if p.LowQuotaThreshold < 0 || p.LowQuotaThreshold > 99 {
		return msg.Threshold.Err()
	}
	if p.Sort != "" && p.Sort != "name" && p.Sort != "quota" && p.Sort != "five_hour" && p.Sort != "weekly" {
		return msg.SortOrder.Err()
	}
	return nil
}
