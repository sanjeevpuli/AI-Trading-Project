// test_driver/main_test.dart
// Test-only entry point that enables Flutter Driver extension.
// This file does NOT modify any production code — it simply wraps
// the existing main() with the driver extension enabled so that
// appium-flutter-driver can interact with ValueKey widgets.
import 'package:flutter_driver/driver_extension.dart';
import 'package:ai_trading_flutter/main.dart' as app;

void main() {
  enableFlutterDriverExtension();
  app.main();
}
