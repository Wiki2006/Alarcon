<?php
/**
 * 2FA DESACTIVADO — Redirección al panel principal
 */
require_once '../includes/auth.php';
header("Location: control.php");
exit;
