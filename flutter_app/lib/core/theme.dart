import 'package:material_ui/material_ui.dart';

// Same palette as web/src/styles.css.
abstract final class Palette {
  static const bg = Color(0xFFF7F5F0);
  static const card = Color(0xFFFFFFFF);
  static const ink = Color(0xFF1D2422);
  static const muted = Color(0xFF55605C);
  static const line = Color(0xFFD8D4CA);
  static const brand = Color(0xFF2F6F5E);
  static const brandSoft = Color(0xFFE3EFE9);
  static const help = Color(0xFF9C2B2B);
  static const danger = Color(0xFFA3242F);
  static const warnBg = Color(0xFFFFF4D6);
  static const warnInk = Color(0xFF5C4300);
  static const errBg = Color(0xFFFDE8E8);
  static const okBg = Color(0xFFE5F4EA);
  static const infoBg = Color(0xFFE8F0FB);
  static const link = Color(0xFF1A5C8F);
}

ThemeData buildTheme() {
  final scheme = ColorScheme.fromSeed(seedColor: Palette.brand).copyWith(
    primary: Palette.brand,
    onPrimary: Colors.white,
    primaryContainer: Palette.brandSoft,
    onPrimaryContainer: Palette.brand,
    secondaryContainer: Palette.brandSoft,
    onSecondaryContainer: Palette.brand,
    surface: Palette.bg,
    onSurface: Palette.ink,
    onSurfaceVariant: Palette.muted,
    outline: const Color(0xFF7A827E),
    outlineVariant: Palette.line,
    error: Palette.danger,
  );
  final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(12));
  const minSize = Size(48, 48);
  final base = ThemeData(colorScheme: scheme, fontFamily: 'Roboto', scaffoldBackgroundColor: Palette.bg);
  return base.copyWith(
    textTheme: base.textTheme.copyWith(
      headlineSmall: base.textTheme.headlineSmall!.copyWith(fontWeight: FontWeight.w700),
      titleMedium: base.textTheme.titleMedium!.copyWith(fontWeight: FontWeight.w700, fontSize: 17),
      bodyMedium: base.textTheme.bodyMedium!.copyWith(fontSize: 15, height: 1.45),
    ),
    pageTransitionsTheme: const PageTransitionsTheme(builders: {
      TargetPlatform.android: FadeForwardsPageTransitionsBuilder(backgroundColor: Palette.bg),
      TargetPlatform.linux: FadeForwardsPageTransitionsBuilder(backgroundColor: Palette.bg),
    }),
    appBarTheme: const AppBarTheme(backgroundColor: Palette.bg, surfaceTintColor: Colors.transparent, foregroundColor: Palette.ink),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Palette.card,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
      errorMaxLines: 4,
      helperMaxLines: 4,
    ),
    filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(shape: shape, minimumSize: minSize)),
    outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(shape: shape, minimumSize: minSize, backgroundColor: Palette.card)),
    textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(minimumSize: minSize, foregroundColor: Palette.link)),
    dialogTheme: const DialogThemeData(backgroundColor: Palette.card, surfaceTintColor: Colors.transparent),
    dividerTheme: const DividerThemeData(color: Palette.line, space: 24),
  );
}
