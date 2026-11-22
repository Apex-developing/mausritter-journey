import { createContext, useContext } from 'react';

/**
 * Навігація між екранами застосунку. Гра не має глобальних вкладок:
 * з будь-якої сцени (мапа, локація, «Група загинула») повертаємося в головне меню.
 */
export interface Nav {
  menu(): void;
}

export const NavContext = createContext<Nav>({ menu: () => {} });
export const useNav = () => useContext(NavContext);
