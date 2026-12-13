import React, { createContext, useContext, useState } from 'react';
import type { UserRole } from '../types';

interface DemoContextValue {
  isDemoMode: boolean;
  demoRole: UserRole;
  setIsDemoMode: (val: boolean) => void;
  setDemoRole: (role: UserRole) => void;
}

const DemoContext = createContext<DemoContextValue | null>(null);

export function DemoProvider({ children }: { children: React.ReactNode }) {
  const [isDemoMode, setIsDemoModeState] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem('campusforge_demo_mode') === 'true';
    } catch {
      return false;
    }
  });
  const [demoRole, setDemoRoleState] = useState<UserRole>('student');

  const setIsDemoMode = (val: boolean) => {
    setIsDemoModeState(val);
    try {
      if (val) {
        window.sessionStorage.setItem('campusforge_demo_mode', 'true');
      } else {
        window.sessionStorage.removeItem('campusforge_demo_mode');
      }
    } catch {
      // Ignore storage failures
    }
  };

  const setDemoRole = (role: UserRole) => {
    setDemoRoleState(role);
  };

  return (
    <DemoContext.Provider value={{ isDemoMode, demoRole, setIsDemoMode, setDemoRole }}>
      {children}
    </DemoContext.Provider>
  );
}

export function useDemo() {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error('useDemo must be used inside DemoProvider');
  return ctx;
}
