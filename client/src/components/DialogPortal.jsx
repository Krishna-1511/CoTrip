import { createPortal } from "react-dom";
import PropTypes from "prop-types";

const DialogPortal = ({ children, className = "" }) =>
  typeof document === "undefined" ? null : createPortal(
    <div className={`fixed inset-0 z-[9990] isolate flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm ${className}`}>
      {children}
    </div>,
    document.body
  );

DialogPortal.propTypes = { children: PropTypes.node.isRequired, className: PropTypes.string };
export default DialogPortal;
