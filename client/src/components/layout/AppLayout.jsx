import {
  useEffect,
  useRef,
  useState
} from 'react';

import {
  Outlet,
  useLocation
} from 'react-router-dom';

import Sidebar from './Sidebar.jsx';
import TopNavigation from './TopNavigation.jsx';
import MobileNavigation from './MobileNavigation.jsx';
import ContentContainer from './ContentContainer.jsx';

import './layout.css';

export default function AppLayout({
  navigationItems = [],
  children
}) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const menuButtonRef = useRef(null);

  const location = useLocation();

  function toggleMenu() {
    setIsMenuOpen((previous) => !previous);
  }

  function closeMenu() {
    setIsMenuOpen(false);
    menuButtonRef.current?.focus();
  }

  useEffect(() => {
    setIsMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!isMenuOpen) {
      return;
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        closeMenu();
      }
    }

    document.addEventListener(
      'keydown',
      handleKeyDown
    );

    return () => {
      document.removeEventListener(
        'keydown',
        handleKeyDown
      );
    };
  }, [isMenuOpen]);

  return (
    <div className="application-layout">

      <a
        href="#layout-main-content"
        className="layout-skip-link"
      >
        Skip to main content
      </a>

      <Sidebar items={navigationItems} />

      <div className="layout-workspace">

        <TopNavigation
          isMenuOpen={isMenuOpen}
          onMenuToggle={toggleMenu}
          menuButtonRef={menuButtonRef}
        />

        <MobileNavigation
          items={navigationItems}
          isOpen={isMenuOpen}
          onNavigate={closeMenu}
        />

        <ContentContainer>
          {children ?? <Outlet />}
        </ContentContainer>

      </div>

    </div>
  );
}