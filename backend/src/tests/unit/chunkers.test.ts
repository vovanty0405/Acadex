import { describe, expect, it } from 'vitest';
import { chunkRegulationDocument } from '../../workers/chunkers/regulation.chunker';
import { chunkSlideDocument } from '../../workers/chunkers/slide.chunker';

describe('chunkers', () => {
  it('chunks Vietnamese regulations by Dieu/Khoan headings with overlap and preserves pageNumber', () => {
    const textPage1 = [
      'CHƯƠNG I QUY ĐỊNH CHUNG',
      'Điều 1. Phạm vi áp dụng',
      'Quy chế này áp dụng cho toàn bộ sinh viên hệ đại học chính quy.',
      'Điều 15. Học bổng khuyến khích học tập',
      'Sinh viên đạt điểm trung bình học kỳ loại Giỏi trở lên và không có học phần nào dưới điểm C sẽ được xét cấp học bổng khuyến khích học tập theo mức quy định. '.repeat(
        10,
      ),
    ].join('\n');

    const chunks = chunkRegulationDocument(
      [{ pageNumber: 5, text: textPage1 }],
      {
        documentId: 'doc-1',
        title: 'Quy chế đào tạo 2026',
        docType: 'REGULATION',
        accessScope: 'SCHOOL_WIDE',
        facultyId: null,
        courseId: null,
      },
      { maxChars: 600, overlapChars: 100 },
    );

    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(chunks[0]?.pageNumber).toBe(5);
    expect(chunks[0]?.slideNumber).toBeNull();
    expect(chunks[0]?.sectionHeading).toContain('CHƯƠNG I');

    const dieu15Chunks = chunks.filter((c) => c.sectionHeading?.includes('Điều 15'));
    expect(dieu15Chunks.length).toBeGreaterThanOrEqual(2);
    expect(dieu15Chunks.every((c) => c.content.length <= 600)).toBe(true);
    expect(dieu15Chunks.every((c) => c.tokenCount > 0)).toBe(true);
  });

  it('strips repeated slide headers/footers and bare page numbers while preserving slide metadata', () => {
    const slides = [
      {
        pageNumber: 1,
        text: 'Trường ĐH Công nghệ UniMind\nTổng quan Tầng Mạng\nIPv4 sử dụng địa chỉ 32-bit.\nBộ môn Mạng máy tính\n1/4',
      },
      {
        pageNumber: 2,
        text: 'Trường ĐH Công nghệ UniMind\nThuật toán Định tuyến\nOSPF dùng Dijkstra tìm đường ngắn nhất.\nBộ môn Mạng máy tính\n2/4',
      },
      {
        pageNumber: 3,
        text: 'Trường ĐH Công nghệ UniMind\n   \nBộ môn Mạng máy tính\nSlide 3', // Header/footer-only slide
      },
      {
        pageNumber: 4,
        text: 'Trường ĐH Công nghệ UniMind\nTCP vs UDP\nTCP đảm bảo truyền tin cậy theo thứ tự.\nBộ môn Mạng máy tính\n4',
      },
    ];

    const chunks = chunkSlideDocument(slides, {
      documentId: 'doc-slide-1',
      title: 'Slide Chương 3 Mạng máy tính',
      docType: 'LECTURE_SLIDE',
      accessScope: 'COURSE',
      facultyId: 'fac-cntt',
      courseId: 'course-it3080',
    });

    // Slide 3 had only repeated header/footer + bare slide number -> skipped cleanly
    expect(chunks).toHaveLength(3);
    expect(chunks.map((c) => c.slideNumber)).toEqual([1, 2, 4]);
    expect(chunks[0]?.sectionHeading).toBe('Tổng quan Tầng Mạng');
    expect(chunks[0]?.content).not.toContain('Trường ĐH Công nghệ UniMind');
    expect(chunks[0]?.content).not.toContain('Bộ môn Mạng máy tính');
    expect(chunks[0]?.content).not.toContain('1/4');
    expect(chunks[0]?.metadata).toEqual({
      docType: 'LECTURE_SLIDE',
      title: 'Slide Chương 3 Mạng máy tính',
      courseId: 'course-it3080',
      slideNumber: 1,
    });
  });
});
