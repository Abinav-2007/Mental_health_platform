import 'package:geolocator/geolocator.dart';
import 'package:material_ui/material_ui.dart';

import '../core/remote.dart';
import '../core/shared.dart';
import '../core/ui.dart';
import 'platform.dart';
import 'widgets.dart';

const eventCategories = {'cultural': 'Cultural', 'religious': 'Religious', 'anti_narcotics': 'Anti-narcotics awareness', 'mental_health': 'Mental-health initiatives', 'community': 'Community', 'wellness': 'Wellness'};

/// Location, saved events and the last list stay on this phone (F05, R02). The server sends every listing and never learns where the phone is.
class EventsPage extends StatefulWidget {
  const EventsPage({super.key});
  @override
  State<EventsPage> createState() => _EventsPageState();
}

class _EventsPageState extends State<EventsPage> {
  Map<String, dynamic>? _place;
  Set<String> _saved = {};
  String _category = '';
  String? _problem;
  bool _loaded = false, _locating = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_loaded) return;
    _loaded = true;
    _restore();
  }

  Future<void> _restore() async {
    final store = patientOf(context).store!;
    final place = await store.meta('events_place'), saved = await store.meta('events_saved');
    if (mounted) {
      setState(() {
        _place = place;
        _saved = {...?(saved as List?)?.cast<String>()};
      });
    }
  }

  void _choose(Map<String, dynamic>? place) {
    setState(() {
      _place = place;
      _problem = null;
    });
    patientOf(context).store?.setMeta('events_place', place);
  }

  Future<void> _locate() async {
    setState(() {
      _locating = true;
      _problem = null;
    });
    String? problem;
    Map<String, dynamic>? place;
    try {
      var p = await Geolocator.checkPermission();
      if (p == LocationPermission.denied) p = await Geolocator.requestPermission();
      if (p == LocationPermission.denied || p == LocationPermission.deniedForever) {
        problem = 'Location permission was not given. Choose a city instead.';
      } else {
        final at = await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.low, timeLimit: Duration(seconds: 10)));
        place = {'name': 'Near you (rounded)', 'lat': roundCoord(at.latitude), 'lng': roundCoord(at.longitude)};
      }
    } catch (_) {
      problem = 'Your location is not available right now. Choose a city instead.';
    }
    if (!mounted) return;
    if (place != null) _choose(place);
    setState(() {
      _locating = false;
      _problem = problem;
    });
  }

  void _toggle(String id) {
    setState(() => _saved = _saved.contains(id) ? ({..._saved}..remove(id)) : {..._saved, id});
    patientOf(context).store?.setMeta('events_saved', _saved.toList());
  }

  @override
  Widget build(BuildContext context) {
    final city = cities.where((c) => c['name'] == _place?['name']).firstOrNull?['name'] as String?;
    return AppPage(title: 'Events near you', children: [
      const Muted('Curated by the admin team, with a source link and the date each listing was last checked. Your location never leaves $thisDevice, and nothing about which events you save or attend is recorded on the server.'),
      SectionCard(children: [
        Select<String?>('City', value: city, options: {null: 'Choose a city…', for (final c in cities) c['name']: c['name']}, onChanged: (n) => _choose(cities.where((c) => c['name'] == n).firstOrNull)),
        Select('Category', value: _category, options: const {'': 'All categories', ...eventCategories}, onChanged: (v) => setState(() => _category = v)),
        Align(alignment: Alignment.centerLeft, child: OutlinedButton.icon(onPressed: _locating ? null : _locate, icon: const Icon(Icons.my_location), label: Text(_locating ? 'Finding you…' : 'Use my location instead'))),
        if (_problem != null) Padding(padding: const EdgeInsets.only(top: 8), child: AlertBox(_problem!, kind: Kind.warn)),
        if (_place != null) Muted('Showing events within $radiusKm km of ${_place!['name']}.', small: true),
      ]),
      Remote('/public/events', cacheKey: 'events', offline: 'Events need a connection the first time. After that, the last list stays readable offline.', builder: (context, d, _) => _list(context, (d['events'] as List).cast())),
    ]);
  }

  List<Widget> _list(BuildContext context, List<Map<String, dynamic>> events) {
    final place = _place;
    if (place == null) return const [Padding(padding: EdgeInsets.all(16), child: Text('Choose a city to see events.', textAlign: TextAlign.center))];
    final now = DateTime.now();
    final shown = [
      for (final e in events)
        // Expired listings never show, even from the saved copy.
        if (DateTime.parse(e['expires_at']).isAfter(now) && (_category.isEmpty || e['category'] == _category))
          if (distanceKm(place['lat'], place['lng'], e['lat'], e['lng']) case final km when km <= radiusKm) (e, km),
    ]..sort((a, b) => (a.$1['starts_at'] as String).compareTo(b.$1['starts_at']));
    if (shown.isEmpty) {
      return [
        SectionCard(title: 'Nothing nearby right now', children: [
          Text('There are no current listings within $radiusKm km${_category.isEmpty ? '' : ' in this category'}. These national resources are always available:'),
          for (final l in helpLines.take(2)) CallRow(label: 'Call ${l['number']}', tel: l['tel'], note: '${l['name']}. ${l['note']}.'),
          const Text('Tele-MANAS also offers video consultations through the helpline. Breathing, sounds and guided discovery in this app work offline.'),
        ]),
      ];
    }
    return [
      for (final (e, km) in shown)
        SectionCard(key: ValueKey(e['id']), title: e['title'], children: [
          Text('${fmtDateTime(e['starts_at'])} · ${e['venue']} · about ${km.round()} km away', style: const TextStyle(fontWeight: FontWeight.w500)),
          const SizedBox(height: 6),
          Text(e['description']),
          Wrapped([StatusBadge(eventCategories[e['category']] ?? e['category']), Muted('Verified ${fmtDate(e['last_verified'])} · Listing ends ${fmtDate(e['expires_at'])}', small: true)]),
          Wrapped([
            OutlinedButton.icon(
              onPressed: () => _toggle(e['id']),
              icon: Icon(_saved.contains(e['id']) ? Icons.bookmark : Icons.bookmark_border),
              label: Text(_saved.contains(e['id']) ? 'Saved on $thisDevice' : 'Save on $thisDevice'),
            ),
            TextButton(onPressed: () => openUrl(context, e['source_url']), child: const Text('Source')),
          ]),
          if (e['sensitive'] == true) const Muted('Sensitive category: no attendance or RSVP is recorded anywhere.', small: true),
        ]),
    ];
  }
}
