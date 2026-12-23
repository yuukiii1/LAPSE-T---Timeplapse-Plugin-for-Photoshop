(function (root) {
  'use strict';
  var CL = (root.ChronoLayer = root.ChronoLayer || {});

  /**
   * Pure-JS ISO BMFF (MP4) Muxer
   * Produces spec-compliant .mp4 files with zero external dependencies.
   * Supports:
   *   1) H.264 (avc1 + avcC) samples from WebCodecs VideoEncoder
   *   2) Motion-JPEG (mjpg/mp4v) fallback samples for environments without WebCodecs/FFmpeg
   */

  function concatUint8(arrays) {
    var total = 0;
    for (var i = 0; i < arrays.length; i++) total += arrays[i].length;
    var out = new Uint8Array(total);
    var pos = 0;
    for (var j = 0; j < arrays.length; j++) {
      out.set(arrays[j], pos);
      pos += arrays[j].length;
    }
    return out;
  }

  function u32(v) {
    var a = new Uint8Array(4);
    a[0] = (v >>> 24) & 0xff;
    a[1] = (v >>> 16) & 0xff;
    a[2] = (v >>> 8) & 0xff;
    a[3] = v & 0xff;
    return a;
  }

  function u16(v) {
    var a = new Uint8Array(2);
    a[0] = (v >>> 8) & 0xff;
    a[1] = v & 0xff;
    return a;
  }

  function ascii(str) {
    var a = new Uint8Array(str.length);
    for (var i = 0; i < str.length; i++) a[i] = str.charCodeAt(i);
    return a;
  }

  function box(type, payloadArrays) {
    var payload = payloadArrays.length === 1 ? payloadArrays[0] : concatUint8(payloadArrays);
    return concatUint8([u32(8 + payload.length), ascii(type), payload]);
  }

  function fullBox(type, version, flags, payloadArrays) {
    var vf = new Uint8Array([
      version & 0xff,
      (flags >>> 16) & 0xff,
      (flags >>> 8) & 0xff,
      flags & 0xff
    ]);
    return box(type, [vf].concat(payloadArrays));
  }

  var IDENTITY_MATRIX = new Uint8Array([
    0x00, 0x01, 0x00, 0x00, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0x00, 0x01, 0x00, 0x00, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0x40, 0x00, 0x00, 0x00
  ]);

  /**
   * Build a complete MP4 Uint8Array.
   * config: {
   *   width, height, timescale (e.g. 90000),
   *   codec: 'avc1' | 'mp4v' | 'mjpg',
   *   avcC: Uint8Array (optional, required for avc1),
   *   samples: [{ data: Uint8Array, duration: number, isKey: boolean }]
   * }
   */
  function muxMP4(config) {
    var width = config.width;
    var height = config.height;
    var timescale = config.timescale || 90000;
    var samples = config.samples || [];
    var codec = config.codec || 'avc1';

    var totalDuration = 0;
    var mdatSize = 8;
    var keyIndices = [];
    for (var i = 0; i < samples.length; i++) {
      totalDuration += samples[i].duration;
      mdatSize += samples[i].data.length;
      if (samples[i].isKey || codec !== 'avc1') keyIndices.push(i + 1);
    }

    var ftyp = box('ftyp', [
      ascii(codec === 'avc1' ? 'isom' : 'mp42'),
      u32(512),
      ascii('isom'),
      ascii('iso2'),
      ascii('avc1'),
      ascii('mp41')
    ]);

    function buildMoov(mdatDataOffset) {
      var mvhd = fullBox('mvhd', 0, 0, [
        u32(0), // creation_time
        u32(0), // modification_time
        u32(timescale),
        u32(totalDuration),
        u32(0x00010000), // rate = 1.0
        u16(0x0100),     // volume = 1.0
        new Uint8Array(10),
        IDENTITY_MATRIX,
        new Uint8Array(24),
        u32(2) // next_track_ID
      ]);

      var tkhd = fullBox('tkhd', 0, 0x000003, [
        u32(0),
        u32(0),
        u32(1), // track_ID
        u32(0),
        u32(totalDuration),
        new Uint8Array(8),
        u16(0), // layer
        u16(0), // alternate_group
        u16(0), // volume
        u16(0),
        IDENTITY_MATRIX,
        u32(width << 16),
        u32(height << 16)
      ]);

      var mdhd = fullBox('mdhd', 0, 0, [
        u32(0),
        u32(0),
        u32(timescale),
        u32(totalDuration),
        u16(0x55c4), // 'und'
        u16(0)
      ]);

      var hdlr = fullBox('hdlr', 0, 0, [
        u32(0),
        ascii('vide'),
        new Uint8Array(12),
        ascii('ChronoLayer Video\0')
      ]);

      var vmhd = fullBox('vmhd', 0, 1, [new Uint8Array(8)]);
      var url = fullBox('url ', 0, 1, []);
      var dref = fullBox('dref', 0, 0, [u32(1), url]);
      var dinf = box('dinf', [dref]);

      // Sample Entry
      var compressor = new Uint8Array(32);
      var sampleEntryChildren = [];
      var entryType = 'avc1';
      if (codec === 'avc1' && config.avcC) {
        entryType = 'avc1';
        sampleEntryChildren.push(box('avcC', [config.avcC]));
      } else {
        entryType = 'jpeg';
      }

      var visualEntry = box(entryType, [
        new Uint8Array(6),
        u16(1), // data_reference_index
        new Uint8Array(16),
        u16(width),
        u16(height),
        u32(0x00480000), // 72 dpi
        u32(0x00480000),
        u32(0),
        u16(1), // frame_count
        compressor,
        u16(0x0018), // depth = 24
        u16(0xffff)  // pre_defined = -1
      ].concat(sampleEntryChildren));

      var stsd = fullBox('stsd', 0, 0, [u32(1), visualEntry]);

      // Run-length encode stts
      var sttsEntries = [];
      for (var s = 0; s < samples.length; s++) {
        var dur = samples[s].duration;
        if (sttsEntries.length > 0 && sttsEntries[sttsEntries.length - 1].dur === dur) {
          sttsEntries[sttsEntries.length - 1].count++;
        } else {
          sttsEntries.push({ count: 1, dur: dur });
        }
      }
      var sttsBody = [u32(sttsEntries.length)];
      for (var ti = 0; ti < sttsEntries.length; ti++) {
        sttsBody.push(u32(sttsEntries[ti].count), u32(sttsEntries[ti].dur));
      }
      var stts = fullBox('stts', 0, 0, sttsBody);

      // Sync sample table (keyframes)
      var stssBody = [u32(keyIndices.length)];
      for (var ki = 0; ki < keyIndices.length; ki++) stssBody.push(u32(keyIndices[ki]));
      var stss = fullBox('stss', 0, 0, stssBody);

      // One chunk containing all samples
      var stsc = fullBox('stsc', 0, 0, [
        u32(1),
        u32(1),
        u32(samples.length),
        u32(1)
      ]);

      // Sample sizes
      var stszBody = [u32(0), u32(samples.length)];
      for (var sz = 0; sz < samples.length; sz++) {
        stszBody.push(u32(samples[sz].data.length));
      }
      var stsz = fullBox('stsz', 0, 0, stszBody);

      // Chunk offset points directly to first byte of mdat payload
      var stco = fullBox('stco', 0, 0, [u32(1), u32(mdatDataOffset)]);

      var stbl = box('stbl', [stsd, stts, stss, stsc, stsz, stco]);
      var minf = box('minf', [vmhd, dinf, stbl]);
      var mdia = box('mdia', [mdhd, hdlr, minf]);
      var trak = box('trak', [tkhd, mdia]);
      return box('moov', [mvhd, trak]);
    }

    // Two-pass moov build to compute exact stco byte offset (faststart: moov before mdat)
    var placeholderMoov = buildMoov(0);
    var mdatDataOffset = ftyp.length + placeholderMoov.length + 8;
    var finalMoov = buildMoov(mdatDataOffset);

    var mdatParts = [u32(mdatSize), ascii('mdat')];
    for (var m = 0; m < samples.length; m++) {
      mdatParts.push(samples[m].data);
    }

    return concatUint8([ftyp, finalMoov].concat(mdatParts));
  }

  CL.mp4Muxer = {
    muxMP4: muxMP4
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
