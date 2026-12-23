// All sounds are generated on the device: no audio files, so no licensing risk.
import 'dart:math';

import 'package:audioplayers/audioplayers.dart';
import 'package:clock/clock.dart';
import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';

import '../core/api.dart';
import '../core/ui.dart';
import 'activities.dart';
import 'platform.dart';
import 'widgets.dart';

const _rate = 22050;
const _seconds = 30; // a whole number of 10-second waves

/// 30 seconds of sound as a WAV file that loops without a click.
/// shortcut: Android's player may pause for a moment at each loop, switch to a gapless player if it is noticeable.
Uint8List makeSound(String generator, [int? seed]) {
  const n = _rate * _seconds, fade = _rate ~/ 2;
  final r = Random(seed);
  final noise = Float64List(n + fade);
  var b0 = 0.0, b1 = 0.0, b2 = 0.0, last = 0.0;
  for (var i = 0; i < noise.length; i++) {
    final w = r.nextDouble() * 2 - 1;
    switch (generator) {
      case 'hum':
        // Whole cycles in 30 seconds, so the ends already meet.
        noise[i] = [110, 165, 220].fold(0.0, (a, f) => a + sin(2 * pi * f * i / _rate)) * 0.15;
      case 'pink':
        b0 = 0.997 * b0 + w * 0.029;
        b1 = 0.985 * b1 + w * 0.032;
        b2 = 0.95 * b2 + w * 0.048;
        noise[i] = (b0 + b1 + b2 + w * 0.05) * 0.5;
      case 'brown' || 'waves':
        last = (last + 0.02 * w) / 1.02;
        noise[i] = last * 3.5;
      default:
        noise[i] = w * 0.3;
    }
  }
  // The extra half second is blended into the start, so the last sample leads into the first.
  if (generator != 'hum') {
    for (var i = 0; i < fade; i++) {
      final t = i / fade;
      noise[i] = noise[i] * sqrt(t) + noise[n + i] * sqrt(1 - t);
    }
  }
  final out = ByteData(44 + n * 2);
  void text(int at, String s) => out.buffer.asUint8List().setAll(at, s.codeUnits);
  text(0, 'RIFF');
  out.setUint32(4, 36 + n * 2, Endian.little);
  text(8, 'WAVEfmt ');
  out.setUint32(16, 16, Endian.little);
  out.setUint16(20, 1, Endian.little); // PCM
  out.setUint16(22, 1, Endian.little); // mono
  out.setUint32(24, _rate, Endian.little);
  out.setUint32(28, _rate * 2, Endian.little);
  out.setUint16(32, 2, Endian.little);
  out.setUint16(34, 16, Endian.little);
  text(36, 'data');
  out.setUint32(40, n * 2, Endian.little);
  for (var i = 0; i < n; i++) {
    final gain = generator == 'waves' ? 0.5 + 0.45 * sin(2 * pi * 0.1 * i / _rate) : 1.0;
    out.setInt16(44 + i * 2, ((noise[i] * gain).clamp(-1.0, 1.0) * 32767).round(), Endian.little);
  }
  return out.buffer.asUint8List();
}

/// The part of the audio plugin this screen needs, so tests can replace it.
class LoopPlayer {
  final _p = AudioPlayer();
  Future<void> play(Uint8List wav, double volume) async {
    await _p.setReleaseMode(ReleaseMode.loop);
    await _p.play(BytesSource(wav, mimeType: 'audio/wav'), volume: volume);
  }

  Future<void> setVolume(double v) => _p.setVolume(v);
  Future<void> dispose() => _p.dispose();
}

class SoundsPage extends StatefulWidget {
  const SoundsPage({super.key, this.newPlayer = LoopPlayer.new});
  final LoopPlayer Function() newPlayer;
  @override
  State<SoundsPage> createState() => _SoundsPageState();
}

class _SoundsPageState extends State<SoundsPage> with ActivityLog {
  static const _builtIn = [{'id': 'w', 'title': 'White noise', 'generator': 'white', 'licence': 'CC0 1.0 (generated)', 'licence_note': 'Synthesised on your device.'}];
  List<Map<String, dynamic>>? _sounds;
  LoopPlayer? _player;
  String? _playing, _error;
  double _volume = 0.5;
  DateTime _started = clock.now();
  bool _loading = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_loading) _load();
    _loading = true;
  }

  Future<void> _load() async {
    final s = patientOf(context);
    Map<String, dynamic>? d;
    try {
      d = await s.api.call('/library/sounds');
      await s.saveView('sounds', d);
    } on ApiError {
      d = (await s.readView('sounds'))?['data']; // the sounds themselves need no connection
    }
    if (mounted) setState(() => _sounds = (d?['sounds'] as List?)?.cast<Map<String, dynamic>>() ?? _builtIn);
  }

  @override
  void dispose() {
    if (_playing != null) _stop();
    super.dispose();
  }

  Future<void> _stop() async {
    final secs = clock.now().difference(_started).inSeconds;
    final player = _player;
    _player = null;
    _playing = null;
    if (mounted) setState(() {});
    if (secs >= 30) await logActivity('sounds', secs);
    await player?.dispose();
  }

  Future<void> _play(Map<String, dynamic> s) async {
    if (_playing != null) await _stop();
    if (!mounted) return;
    final player = widget.newPlayer();
    setState(() {
      _error = null;
      _player = player;
      _playing = s['id'];
      _started = clock.now();
    });
    try {
      final wav = await compute(makeSound, s['generator'] as String);
      if (_player == player) await player.play(wav, _volume);
    } catch (_) {
      if (_player != player) return;
      _player = null;
      if (mounted) {
        setState(() {
          _playing = null;
          _error = '${thisDevice[0].toUpperCase()}${thisDevice.substring(1)} could not play the sound. Please try again.';
        });
      }
      await player.dispose();
    }
  }

  @override
  Widget build(BuildContext context) => AppPage(title: 'Sounds', children: [
        if (_error != null) AlertBox(_error!, kind: Kind.bad, onClose: () => setState(() => _error = null)),
        SectionCard(children: [
          const Text('Volume', style: TextStyle(fontWeight: FontWeight.w500)),
          Slider(
            value: _volume,
            divisions: 20,
            label: '${(_volume * 100).round()}%',
            semanticFormatterCallback: (v) => 'Volume ${(v * 100).round()} percent',
            onChanged: (v) {
              setState(() => _volume = v);
              _player?.setVolume(v);
            },
          ),
          if (_sounds == null) const Loading(),
          for (final s in _sounds ?? const <Map<String, dynamic>>[]) ...[
            const Divider(),
            Row(children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(s['title'], style: const TextStyle(fontWeight: FontWeight.w700)),
                  Muted('Licence: ${s['licence']}. ${s['licence_note']}', small: true),
                ]),
              ),
              const SizedBox(width: 12),
              _playing == s['id']
                  ? IconButton.outlined(onPressed: _stop, icon: const Icon(Icons.stop), tooltip: 'Stop ${s['title']}')
                  : IconButton.filled(onPressed: () => _play(s), icon: const Icon(Icons.play_arrow), tooltip: 'Play ${s['title']}'),
            ]),
          ],
          const Muted('Listening for 30 seconds or more is logged to your activities.', small: true),
        ]),
        moodTaps,
      ]);
}
